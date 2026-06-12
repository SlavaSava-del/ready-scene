import * as THREE from 'three'

import { GLTFLoader } from 'three/examples/jsm/Addons.js'
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import Stats from 'three/examples/jsm/libs/stats.module.js'

import { EffectComposer } from 'three/examples/jsm/Addons.js'
import { RenderPass } from 'three/examples/jsm/Addons.js'
import { ShaderPass } from 'three/examples/jsm/Addons.js'
import { OutputPass } from 'three/examples/jsm/Addons.js'
import { UnrealBloomPass } from 'three/examples/jsm/Addons.js'
import { BokehPass } from 'three/examples/jsm/Addons.js'
import { VignetteShader } from 'three/examples/jsm/Addons.js'
import { FXAAShader } from 'three/examples/jsm/Addons.js'

// Отображение FPS
const stats = new Stats()
document.body.appendChild(stats.dom)

// Настройки
const config = {
	shadows: {
		resolution: 2048,
		normalBias: .05 // Значение, чтобы задавать смещение нормалей, для предотвращения артефактов (теневое акнэ)
	},
	lighting: {
		ambientItensity: .4,
		directionalItensity: 2,
		directionalPosition: [ 5, 10, 7 ]
	},
	camera: {
		fov: 60, // От 45-50 гр. - естественный вид, 60-85 - кинемотаграфичный, >90 - еффект рыбьего глаза
		position: [ 4, 4, 8 ],
		near: .1,
		far: 1000,
	},
	materials: {
		roughness: .7,
		metalness: 0
	}
}

const scene = new THREE.Scene()

const loader = new GLTFLoader()

const processModel = (gltf) => {
	gltf.scene.rotation.y = Math.PI / 2

	gltf.scene.traverse((child) => {
		if (child.isMesh) {
			child.material = new THREE.MeshStandardMaterial({
				map: child.material.map,
				color: child.material.color,
				transparent: child.material.transparent,
				opacity: child.material.opacity,
				alphaMap: child.material.alphaMap,
				roughness: .7,
				metalness: 0
			})
			child.castShadow = true
			child.receiveShadow = true
		}
	})

	scene.add(gltf.scene)

	hidePreloader()
}

const preloader = document.getElementById('preloader')

function hidePreloader() {
	if (!preloader) return

	let opacity = 1
	const fadeInterval = setInterval(() => {
		opacity -= .05
		preloader.style.opacity = opacity

		if (opacity <= 0) {
			clearInterval(fadeInterval)
			preloader.style.display = 'none'
		}
	}, 30)
}

loader.load(
	'models/scene-my-optimized.glb',
	processModel,
	(progress) => {
		preloader.textContent = `Загрузка: ${Math.round((progress.loaded / progress.total) * 100)}%`
	},
	(error) => {
		console.error('Ошибка загрузки:', error)
	}
)

scene.add(new THREE.AmbientLight('#fff', config.lighting.ambientItensity))

const directionalLight = new THREE.DirectionalLight('#fff', config.lighting.directionalItensity)
directionalLight.position.fromArray(config.lighting.directionalPosition)
directionalLight.castShadow = true
directionalLight.shadow.mapSize.width = config.shadows.resolution
directionalLight.shadow.mapSize.height = config.shadows.resolution
directionalLight.shadow.normalBias = config.shadows.normalBias
directionalLight.shadow.camera.far = 40
scene.add(directionalLight)

const gradientTexture = new THREE.CanvasTexture(createSkyGradient())
scene.background = gradientTexture

function createSkyGradient() {
	const canvas = document.createElement('canvas')
	canvas.width = 1
	canvas.height = 256
	const ctx = canvas.getContext('2d')
	const gradient = ctx.createLinearGradient(0, 0, 0, 256)
	gradient.addColorStop(0, '#0038a8')
	gradient.addColorStop(1, '#66a3ff')
	ctx.fillStyle = gradient
	ctx.fillRect(0, 0, 1, 256)
	return canvas
}

const camera = new THREE.PerspectiveCamera(
	config.camera.fov,
	window.innerWidth / window.innerHeight,
	config.camera.near,
	config.camera.far
)
camera.position.set(...config.camera.position)

const renderer = new THREE.WebGLRenderer({
	// antialias: true, // Сглаживание
	powerPreference: 'high-performance', // Использовать всю мощь GPU
	depth: true // Включается буфер глубины для корректного отображения отображающихся объектов
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.physicallyCorrectLights = true
renderer.shadowMap.enabled = true // Поддержка теней
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.setSize(window.innerWidth, window.innerHeight)
document.body.appendChild(renderer.domElement) // Рендерер создает canvas в body

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true // Эффект инерции
controls.dampingFactor = .025
controls.enableRotate = false
controls.enableZoom = false
controls.enablePan = false

const mouse = { x: 0, y: 0 }
const targetCamera = {
	x: 0, y: 0, z: 0,
	offSetX: 0, offSetY: 0, offSetZ: 0
}

// Сцена → RenderPass → Bloom → Bokeh → Vignette → FXAA → Output
const composer = new EffectComposer(renderer)

const renderPass = new RenderPass(scene, camera)
composer.addPass(renderPass)

const bloomPass = new UnrealBloomPass(
	new THREE.Vector2(window.innerWidth, window.innerHeight),
	.15,
	.75,
	.6
)
composer.addPass(bloomPass)

const bokehParams = {
	focus: 1.2,
	aperture: .004,
	maxblur: .01
}
const bokehPass = new BokehPass(scene, camera, bokehParams)
composer.addPass(bokehPass)

const vignetteShader = VignetteShader
const vignettePass = new ShaderPass(vignetteShader)
vignettePass.uniforms['offset'].value = 1.25
vignettePass.uniforms['darkness'].value = 1
composer.addPass(vignettePass)

const fxaaPass = new ShaderPass(FXAAShader)
fxaaPass.material.uniforms['resolution'].value.set(
	1 / (window.innerWidth * renderer.getPixelRatio()),
	1 / (window.innerHeight * renderer.getPixelRatio())
)
composer.addPass(fxaaPass)

const outputPass = new OutputPass()
composer.addPass(outputPass)

const animate = () => {
	requestAnimationFrame(animate)
	stats.begin()

	targetCamera.x = targetCamera.offSetX + 5 * Math.cos(mouse.x * Math.PI * .3)
	targetCamera.y = targetCamera.offSetY + 2 + mouse.y * 1.25
	targetCamera.z = targetCamera.offSetZ + 5 * Math.sin(mouse.x * Math.PI * .3)

	camera.position.lerp(
		new THREE.Vector3(targetCamera.x, targetCamera.y, targetCamera.z),
		.01
	)

	controls.update()

	// renderer.render(scene, camera)
	composer.render()

	stats.end()
}
animate()

// window.addEventListener('mousemove', (e) => {
// 	mouse.x = (e.clientX / window.innerWidth) * 2 - 1
// 	mouse.y = -(e.clientY / window.innerHeight) * 2 + 1
// })

// window.addEventListener('mousemove', (e) => {
// 	const mouseX = (e.clientX / window.innerWidth) * 2 - 1
// 	const mouseY = -(e.clientY / window.innerHeight) * 2 + 1
// 	directionalLight.position.set(mouseX * 10, mouseY * 10, 0)
// })

window.addEventListener('resize', () => {
	camera.aspect = window.innerWidth / window.innerHeight
	camera.updateProjectionMatrix()

	renderer.setSize(window.innerWidth / window.innerHeight)
	composer.setSize(window.innerWidth / window.innerHeight)

	fxaaPass.material.uniforms['resolution'].value.set(
		1 / (window.innerWidth * renderer.getPixelRatio()),
		1 / (window.innerHeight * renderer.getPixelRatio())
  )
})

document.querySelectorAll('.position').forEach(button => {
	button.addEventListener('click', () => {
		const position = button.dataset.position.split(', ').map(Number)
		// console.log(position)

		targetCamera.offSetX = position[0]
		targetCamera.offSetY = position[1]
		targetCamera.offSetZ = position[2]
	})
})