import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Inspector } from "three/addons/inspector/Inspector.js";
import {
	AnaglyphAlgorithm,
	AnaglyphColorMode,
	anaglyphPass,
} from "three/addons/tsl/display/AnaglyphPassNode.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import {
	Fn,
	float,
	hash,
	instanceIndex,
	mix,
	mul,
	pass,
	range,
	select,
	TWO_PI,
	uint,
	uniform,
	uv,
	varying,
	vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";

/**
 * Base
 */
// Canvas
const canvas = document.querySelector("canvas.threejs");

// Scene
const scene = new THREE.Scene();

/**
 * Sizes
 */
const sizes = {
	width: window.innerWidth,
	height: window.innerHeight,
};

window.addEventListener("resize", () => {
	// Update sizes
	sizes.width = window.innerWidth;
	sizes.height = window.innerHeight;

	// Update camera
	camera.aspect = sizes.width / sizes.height;
	camera.updateProjectionMatrix();

	// Update renderer
	renderer.setSize(sizes.width, sizes.height);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

/**
 * Camera
 */
// Base camera
const camera = new THREE.PerspectiveCamera(
	35,
	sizes.width / sizes.height,
	0.1,
	100,
);
camera.position.x = -4;
camera.position.y = 2;
camera.position.z = 2;
scene.add(camera);

// Controls
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0, 0);
controls.enableDamping = true;

/**
 * Renderer
 */
const renderer = new THREE.WebGPURenderer({
	canvas: canvas,
	antialias: true,
});
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x111111);
renderer.inspector = new Inspector();
await renderer.init();

/**
 * Post processing
 */
const renderPipeline = new THREE.RenderPipeline(renderer);

const uBloomThreshold = uniform(0);
const uBloomStrength = uniform(0.05);

// Standard 2D pass
const scenePass = pass(scene, camera);
const scenePassColor = scenePass.getTextureNode("output");
const sceneBloomPass = bloom(
	scenePassColor,
	uBloomStrength,
	0,
	uBloomThreshold,
);
const normalOutputNode = scenePassColor.add(sceneBloomPass);

// Anaglyph stereo pass
const stereoPass = anaglyphPass(scene, camera);
const stereoPassColor = stereoPass.getTextureNode("output");
const stereoBloomPass = bloom(
	stereoPassColor,
	uBloomStrength,
	0,
	uBloomThreshold,
);
const anaglyphOutputNode = stereoPassColor.add(stereoBloomPass);

const stereoParams = {
	enabled: true,
	eyeSep: 0.14,
	autoConvergence: false,
	convergenceOffset: -0.25,
	planeDistance: camera.position.distanceTo(controls.target),
	algorithm: AnaglyphAlgorithm.GREY,
	colorMode: AnaglyphColorMode.RED_CYAN,
};

stereoPass.eyeSep = stereoParams.eyeSep;
stereoPass.planeDistance = stereoParams.planeDistance;
stereoPass.algorithm = stereoParams.algorithm;
stereoPass.colorMode = stereoParams.colorMode;

const updateRenderPipeline = () => {
	renderPipeline.outputNode = stereoParams.enabled
		? anaglyphOutputNode
		: normalOutputNode;
	renderPipeline.needsUpdate = true;
};

updateRenderPipeline();

const bloomGui = renderer.inspector.createParameters("Bloom").close();
bloomGui.add(uBloomThreshold, "value", 0, 2, 0.01).name("threshold");
bloomGui.add(uBloomStrength, "value", 0, 2, 0.01).name("strength");

const stereoGui = renderer.inspector.createParameters("Estereoscopia");
stereoGui
	.add(stereoParams, "enabled")
	.name("anaglifo activo")
	.onChange(updateRenderPipeline);
stereoGui.add(stereoParams, "eyeSep", 0, 0.6, 0.005).name("separación ojos");
stereoGui.add(stereoParams, "autoConvergence").name("convergencia al centro");
stereoGui
	.add(stereoParams, "convergenceOffset", -4, 4, 0.05)
	.name("offset plano 0");
stereoGui
	.add(stereoParams, "planeDistance", 0.2, 20, 0.05)
	.name("distancia plano 0")
	.listen();
stereoGui
	.add(stereoParams, "algorithm", {
		Dubois: AnaglyphAlgorithm.DUBOIS,
		True: AnaglyphAlgorithm.TRUE,
		Grey: AnaglyphAlgorithm.GREY,
		Colour: AnaglyphAlgorithm.COLOUR,
		"Half-Colour": AnaglyphAlgorithm.HALF_COLOUR,
		Optimised: AnaglyphAlgorithm.OPTIMISED,
		Compromise: AnaglyphAlgorithm.COMPROMISE,
	})
	.name("algoritmo")
	.onChange((value) => {
		stereoPass.algorithm = value;
	});
stereoGui
	.add(stereoParams, "colorMode", {
		"Rojo / Cian": AnaglyphColorMode.RED_CYAN,
		"Magenta / Cian": AnaglyphColorMode.MAGENTA_CYAN,
		"Magenta / Verde": AnaglyphColorMode.MAGENTA_GREEN,
	})
	.name("lentes")
	.onChange((value) => {
		stereoPass.colorMode = value;
	});

/**
 * Cycle parameters & state
 */
const cycleParams = {
	estado: "Rotación",
	loop: true,
	rotationDuration: 25,
	collapseDuration: 5,
	pauseDuration: 4,
	bigBangDuration: 3,
	rotationSpeed: 0.02,
	collapseSpin: 6,
	collapseAcceleration: 2.6,
	collapseStagger: 0.45,
	collapseCoreGlow: 2.5,
	bigBangPower: 3,
	bigBangSwirl: 3.5,
	bigBangStagger: 0.35,
	bigBangFlash: 4,
};

const cycleState = {
	phase: "rotation", // 'bigbang' | 'rotation' | 'collapse' | 'pause' | 'finished'
	phaseTime: 0,
};

// Uniforms
const uGalaxyTime = uniform(0);
const uCollapseFlow = uniform(0);
const uCollapseProgress = uniform(0);
const uBigBangProgress = uniform(1);
const uVisible = uniform(1);

const uCollapseSpin = uniform(cycleParams.collapseSpin);
const uCollapseAcceleration = uniform(cycleParams.collapseAcceleration);
const uCollapseStagger = uniform(cycleParams.collapseStagger);
const uCollapseCoreGlow = uniform(cycleParams.collapseCoreGlow);

const uBigBangPower = uniform(cycleParams.bigBangPower);
const uBigBangSwirl = uniform(cycleParams.bigBangSwirl);
const uBigBangStagger = uniform(cycleParams.bigBangStagger);
const uBigBangFlash = uniform(cycleParams.bigBangFlash);

const startPhase = (nextPhase) => {
	cycleState.phase = nextPhase;
	cycleState.phaseTime = 0;

	if (nextPhase === "bigbang") {
		uGalaxyTime.value += Math.random();
		uCollapseFlow.value = 0;
		uBigBangProgress.value = 0;
		uCollapseProgress.value = 0;
		uVisible.value = 1;
	} else if (nextPhase === "rotation") {
		uCollapseFlow.value = 0;
		uBigBangProgress.value = 1;
		uCollapseProgress.value = 0;
		uVisible.value = 1;
	} else if (nextPhase === "collapse") {
		uCollapseFlow.value = 0;
		uBigBangProgress.value = 1;
		uCollapseProgress.value = 0;
		uVisible.value = 1;
	} else if (nextPhase === "pause" || nextPhase === "finished") {
		uCollapseFlow.value = 0;
		uBigBangProgress.value = 0;
		uCollapseProgress.value = 1;
		uVisible.value = 0;
	}
};

const cycleActions = {
	triggerCollapse: () => startPhase("collapse"),
	triggerBigBang: () => startPhase("bigbang"),
	resetRotation: () => startPhase("rotation"),
};

// Inspector GUI for cycle & behavior
const cycleGui = renderer.inspector.createParameters("Ciclo Galaxia");
cycleGui.add(cycleParams, "estado").name("estado").listen();
cycleGui.add(cycleParams, "loop").name("loop");
cycleGui
	.add(cycleParams, "rotationDuration", 1, 60, 0.5)
	.name("duración rotación (s)");
cycleGui
	.add(cycleParams, "collapseDuration", 0.5, 20, 0.1)
	.name("duración colapso (s)");
cycleGui.add(cycleParams, "pauseDuration", 0, 20, 0.5).name("pausa vacío (s)");
cycleGui
	.add(cycleParams, "bigBangDuration", 0.5, 15, 0.1)
	.name("duración big bang (s)");
cycleGui
	.add(cycleParams, "rotationSpeed", 0, 0.1, 0.002)
	.name("velocidad giro");
cycleGui.add(cycleActions, "triggerCollapse").name("Disparar colapso");
cycleGui.add(cycleActions, "triggerBigBang").name("Reiniciar (Big Bang)");
cycleGui.add(cycleActions, "resetRotation").name("Volver a rotación");

const collapseGui = cycleGui.addFolder("Comportamiento Colapso");
collapseGui.add(uCollapseSpin, "value", 0, 20, 0.1).name("espiral succión");
collapseGui
	.add(uCollapseAcceleration, "value", 1.2, 5, 0.1)
	.name("aceleración");
collapseGui
	.add(uCollapseStagger, "value", 0, 0.7, 0.05)
	.name("desfasaje centro→borde");
collapseGui.add(uCollapseCoreGlow, "value", 0, 8, 0.1).name("destello central");

const bigBangGui = cycleGui.addFolder("Comportamiento Big Bang");
bigBangGui.add(uBigBangPower, "value", 1, 6, 0.1).name("fuerza explosión");
bigBangGui.add(uBigBangSwirl, "value", -10, 10, 0.1).name("giro expansión");
bigBangGui
	.add(uBigBangStagger, "value", 0, 0.7, 0.05)
	.name("desfasaje partículas");
bigBangGui.add(uBigBangFlash, "value", 0, 10, 0.1).name("destello inicial");

/**
 * Galaxy
 */
const count = 10000;

// Material
const material = new THREE.SpriteNodeMaterial({
	blending: THREE.AdditiveBlending,
	depthTest: false,
	depthWrite: false,
});

// Shared per-particle random attributes
const baseProgressOffset = range(0, 1);
const spreadRandom = range(0, 1);
const baseScale = range(0, 0.025);
const particleRand = hash(instanceIndex.add(999));

// Varyings
const progress = varying(0);
const localCollapseVarying = varying(0);

// Helper calculations shared between position and scale
const computeLocalBigBang = (p) => {
	const burstEnd = float(1).sub(
		uBigBangStagger.mul(p.mul(0.5).add(particleRand.mul(0.5))),
	);
	return uBigBangProgress.div(burstEnd.max(0.05)).clamp(0, 1);
};

const computeLocalCollapse = (p) => {
	const collapseEnd = float(1).sub(
		uCollapseStagger.mul(p.mul(0.7).add(particleRand.mul(0.3))),
	);
	return uCollapseProgress.div(collapseEnd.max(0.05)).clamp(0, 1);
};

// Random spherical position
const randomSphericalPosition = Fn(
	([seed = uint(0), radius = float(1)]) => {
		const u = hash(seed);
		const v = hash(seed.add(123).mul(2));
		const theta = u.mul(TWO_PI);
		const phi = v.remap(0, 1, -1, 1).acos();
		const sinPhi = phi.sin();

		return vec3(
			theta.sin().mul(sinPhi),
			phi.cos(),
			theta.cos().mul(sinPhi),
		).mul(radius);
	},
	{ seed: "uint", radius: "float", return: "vec3" },
);

// Position
material.positionNode = Fn(() => {
	const newPosition = vec3(0);

	// Progress (baseProgress freezes wrapping during collapse while uCollapseFlow preserves exact orbital velocity)
	const baseProgress = baseProgressOffset.add(uGalaxyTime).fract();
	const currentProgress = baseProgress.add(uCollapseFlow).clamp(0, 1);
	progress.assign(currentProgress);

	// Big Bang & Collapse local curves
	const localBigBang = computeLocalBigBang(baseProgress);
	const expandFactor = float(1).sub(
		localBigBang.oneMinus().max(0).pow(uBigBangPower),
	);

	const localCollapse = computeLocalCollapse(baseProgress);
	localCollapseVarying.assign(localCollapse);
	const collapsePull = localCollapse.max(0).pow(uCollapseAcceleration);

	const radialScale = expandFactor.mul(collapsePull.oneMinus());

	// Branches
	const angle = instanceIndex.toFloat().mod(3).div(3).mul(TWO_PI);
	angle.addAssign(currentProgress.mul(2).exp());
	angle.addAssign(uBigBangSwirl.mul(expandFactor.oneMinus()));
	angle.addAssign(uCollapseSpin.mul(collapsePull));

	const radius = currentProgress.oneMinus().mul(3).mul(radialScale);

	newPosition.x.assign(angle.cos().mul(radius));
	newPosition.z.assign(angle.sin().mul(radius));

	// Spread
	const spreadRadius = currentProgress
		.oneMinus()
		.mul(spreadRandom)
		.mul(radialScale);
	const spread = randomSphericalPosition(instanceIndex, spreadRadius);
	newPosition.addAssign(spread);

	return newPosition;
})();

// Scale
material.scaleNode = Fn(() => {
	const baseProgress = baseProgressOffset.add(uGalaxyTime).fract();
	const currentProgress = baseProgress.add(uCollapseFlow).clamp(0, 1);

	const localBigBang = computeLocalBigBang(baseProgress);
	const expandFactor = float(1).sub(
		localBigBang.oneMinus().max(0).pow(uBigBangPower),
	);
	const localCollapse = computeLocalCollapse(baseProgress);

	const bigBangScale = uBigBangProgress
		.smoothstep(0, 0.06)
		.mul(mix(0.35, 1.0, expandFactor));
	const centerFadeOut = currentProgress.smoothstep(0.96, 1.0).oneMinus();
	const collapseScale = localCollapse
		.smoothstep(0.75, 1.0)
		.oneMinus()
		.mul(centerFadeOut);

	return baseScale.mul(bigBangScale).mul(collapseScale).mul(uVisible);
})();

// Color
material.colorNode = Fn(() => {
	// Shape
	const distanceToCenter = uv().sub(0.5).length();
	const shape1 = float(0.5).step(distanceToCenter);
	const shape2 = shape1.sub(float(0.4).step(distanceToCenter));
	const shapePingPong = instanceIndex.mod(2);
	const shape = select(shapePingPong.equal(0), shape1, shape2);

	// Base fade (smooth fade-in at outer edge + clean fade-out right at the center)
	const centerFadeOut = progress.smoothstep(0.96, 1.0).oneMinus();
	const baseFade = progress.remapClamp(0, 0.5, 0, 1).pow(2).mul(centerFadeOut);

	// Big Bang appearance & flash
	const bigBangAppear = uBigBangProgress.smoothstep(0, 0.05);
	const bigBangFlashEnv = uBigBangProgress
		.smoothstep(0, 0.06)
		.mul(uBigBangProgress.smoothstep(0.06, 0.5).oneMinus());

	// Collapse core glow & fade out
	const collapseGlowEnv = localCollapseVarying
		.smoothstep(0.45, 0.85)
		.mul(localCollapseVarying.smoothstep(0.85, 1.0).oneMinus())
		.mul(centerFadeOut);
	const collapseFadeOut = localCollapseVarying.smoothstep(0.85, 1.0).oneMinus();

	// Combined intensity
	const normalIntensity = baseFade.mul(bigBangAppear).mul(collapseFadeOut);
	const extraGlow = bigBangFlashEnv
		.mul(uBigBangFlash)
		.mul(0.2)
		.add(collapseGlowEnv.mul(uCollapseCoreGlow).mul(0.35));
	const intensity = normalIntensity.add(extraGlow).mul(uVisible);

	// Final
	const final = mul(shape, intensity, 10);

	return vec3(final);
})();

// Sprite
const galaxy = new THREE.Sprite(material);
galaxy.count = count;
scene.add(galaxy);

/**
 * Animate
 */
let lastTime = performance.now();

const smoothstepJS = (edge0, edge1, x) => {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
};

const updateCycle = (delta) => {
	cycleState.phaseTime += delta;

	if (cycleState.phase === "rotation") {
		uGalaxyTime.value += delta * cycleParams.rotationSpeed;
		const remaining = Math.max(
			0,
			cycleParams.rotationDuration - cycleState.phaseTime,
		);
		cycleParams.estado = `Rotación (${remaining.toFixed(1)}s)`;

		if (cycleState.phaseTime >= cycleParams.rotationDuration)
			startPhase("collapse");
	} else if (cycleState.phase === "collapse") {
		const duration = Math.max(cycleParams.collapseDuration, 0.05);
		const t = Math.min(cycleState.phaseTime / duration, 1);
		uCollapseProgress.value = t;

		// Keep the existing spiral flow moving continuously into the center (without respawning outside)
		uCollapseFlow.value += delta * cycleParams.rotationSpeed;

		const remaining = Math.max(0, duration - cycleState.phaseTime);
		cycleParams.estado = `Colapso (${remaining.toFixed(1)}s)`;

		if (t >= 1) startPhase("pause");
	} else if (cycleState.phase === "pause") {
		const remaining = Math.max(
			0,
			cycleParams.pauseDuration - cycleState.phaseTime,
		);
		cycleParams.estado = `Pausa (${remaining.toFixed(1)}s)`;

		if (cycleState.phaseTime >= cycleParams.pauseDuration) {
			if (cycleParams.loop) startPhase("bigbang");
			else startPhase("finished");
		}
	} else if (cycleState.phase === "bigbang") {
		const duration = Math.max(cycleParams.bigBangDuration, 0.05);
		const t = Math.min(cycleState.phaseTime / duration, 1);
		uBigBangProgress.value = t;

		// Ramp orbital flow smoothly into full rotationSpeed during the second half of the Big Bang
		const speedBlend = smoothstepJS(0.5, 1.0, t);
		uGalaxyTime.value += delta * cycleParams.rotationSpeed * speedBlend;

		const remaining = Math.max(0, duration - cycleState.phaseTime);
		cycleParams.estado = `Big Bang (${remaining.toFixed(1)}s)`;

		if (t >= 1) startPhase("rotation");
	} else if (cycleState.phase === "finished") {
		cycleParams.estado = "Finalizado";
		if (cycleParams.loop) startPhase("bigbang");
	}
};

const tick = () => {
	const now = performance.now();
	const delta = Math.min((now - lastTime) * 0.001, 0.1);
	lastTime = now;

	// Update cycle
	updateCycle(delta);

	// Update controls
	controls.update();
	camera.updateMatrixWorld();

	// Update stereo parameters
	if (stereoParams.enabled) {
		stereoPass.eyeSep = stereoParams.eyeSep;

		if (stereoParams.autoConvergence) {
			const targetDistance = camera.position.distanceTo(controls.target);
			stereoParams.planeDistance = Math.max(
				camera.near + 0.1,
				targetDistance + stereoParams.convergenceOffset,
			);
		}

		stereoPass.planeDistance = Math.max(
			camera.near + 0.1,
			stereoParams.planeDistance,
		);
	}

	// Render
	renderPipeline.render();
	// renderer.render(scene, camera)
};

renderer.setAnimationLoop(tick);
