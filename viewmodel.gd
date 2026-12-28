extends Node3D

# mani, torcia in mano e fiato: figlio della telecamera del giocatore
const LAYER := 128   # solo le mani: la torcia non le abbaglia e le telecamere non le vedono

var player: CharacterBody3D
var torch: SpotLight3D
var smoke: Texture2D
var right := Node3D.new()
var left := Node3D.new()
var lens := StandardMaterial3D.new()
var sound := AudioStreamPlayer.new()
var vapor := GPUParticles3D.new()
var walk := 0.0
var effort := 0.0    # 0 = riposato, 1 = senza fiato
var next_breath := 1.0

func _ready():
	var skin := material(Color(0.56, 0.39, 0.3), 0.6)
	var grain := FastNoiseLite.new()
	grain.frequency = 0.04
	var tex := NoiseTexture2D.new()
	tex.noise = grain
	tex.seamless = true
	var tones := Gradient.new()
	tones.colors = PackedColorArray([Color(0.84, 0.8, 0.79), Color.WHITE])
	tex.color_ramp = tones
	skin.albedo_texture = tex
	skin.uv1_triplanar = true
	skin.uv1_scale = Vector3.ONE * 9
	var cloth := material(Color(0.11, 0.135, 0.11), 0.95)
	add_child(right)
	add_child(left)
	for side in [[right, "r"], [left, "l"]]:
		mesh(side[0], load("res://assets/models/hands/hand_%s.obj" % side[1]), skin)
		mesh(side[0], load("res://assets/models/hands/sleeve_%s.obj" % side[1]), cloth)
	build_torch()
	# luce debole solo per le mani, altrimenti al buio spariscono
	var fill := OmniLight3D.new()
	fill.light_color = Color(0.6, 0.68, 0.85)
	fill.light_energy = 0.2
	fill.omni_range = 1.2
	fill.position = Vector3(0, 0.1, -0.15)
	fill.light_cull_mask = LAYER
	add_child(fill)
	torch.light_cull_mask &= ~LAYER
	add_child(sound)
	sound.stream = load("res://assets/sfx/breath.wav")
	build_vapor()

func material(color: Color, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	return m

func mesh(parent: Node3D, shape: Mesh, m: Material, at := Vector3.ZERO) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = shape
	node.material_override = m
	node.position = at
	node.layers = LAYER
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)
	return node

func tube(z: float, length: float, front: float, back: float, m: Material, at_y := 0.0):
	var c := CylinderMesh.new()
	c.top_radius = front
	c.bottom_radius = back
	c.height = length
	c.radial_segments = 40
	mesh(right, c, m, Vector3(0, at_y, z)).rotation.x = -PI / 2

func build_torch():
	var metal := material(Color(0.05, 0.05, 0.055), 0.35)
	metal.metallic = 0.85
	var rubber := material(Color(0.02, 0.02, 0.02), 0.9)
	var steel := material(Color(0.4, 0.4, 0.42), 0.3)
	steel.metallic = 1.0
	tube(0.01, 0.17, 0.022, 0.022, metal)
	for i in 6:   # anelli dell'impugnatura
		tube(0.055 - i * 0.019, 0.006, 0.0232, 0.0232, rubber)
	tube(0.102, 0.016, 0.022, 0.019, rubber)
	tube(-0.092, 0.035, 0.033, 0.022, metal)
	tube(-0.122, 0.026, 0.034, 0.034, metal)
	tube(-0.137, 0.005, 0.035, 0.035, steel)
	lens.emission = Color(1, 0.93, 0.75)
	lens.emission_energy_multiplier = 3.0
	lens.albedo_color = Color(0.25, 0.27, 0.3)
	lens.metallic = 0.6
	lens.roughness = 0.1
	tube(-0.1399, 0.002, 0.029, 0.029, lens)
	tube(0.0, 0.02, 0.006, 0.006, material(Color(0.5, 0.05, 0.03), 0.5), 0.0)
	right.get_child(-1).rotation = Vector3.ZERO
	right.get_child(-1).position = Vector3(-0.006, 0.022, -0.062)

func build_vapor():
	var draw := StandardMaterial3D.new()
	draw.albedo_texture = smoke
	draw.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	draw.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	draw.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	draw.billboard_keep_scale = true
	draw.particles_anim_h_frames = 1
	draw.particles_anim_v_frames = 1
	draw.vertex_color_use_as_albedo = true
	var fade := Gradient.new()
	fade.offsets = PackedFloat32Array([0.0, 0.25, 1.0])
	fade.colors = PackedColorArray([Color(0.6, 0.65, 0.72, 0), Color(0.6, 0.65, 0.72, 0.09), Color(0.6, 0.65, 0.72, 0)])
	var ramp := GradientTexture1D.new()
	ramp.gradient = fade
	var grow := Curve.new()
	grow.add_point(Vector2(0, 0.25))
	grow.add_point(Vector2(1, 1.0))
	var size := CurveTexture.new()
	size.curve = grow
	var move := ParticleProcessMaterial.new()
	move.direction = Vector3(0, -0.1, -1)
	move.spread = 14.0
	move.initial_velocity_min = 0.25
	move.initial_velocity_max = 0.55
	move.damping_min = 0.3
	move.damping_max = 0.5
	move.gravity = Vector3(0, 0.12, 0)
	move.angle_min = -180.0
	move.angle_max = 180.0
	move.scale_curve = size
	move.color_ramp = ramp
	var quad := QuadMesh.new()
	quad.size = Vector2(0.3, 0.3)
	quad.material = draw
	vapor.amount = 18
	vapor.lifetime = 1.3
	vapor.one_shot = true
	vapor.explosiveness = 0.55
	vapor.local_coords = false
	vapor.emitting = false
	vapor.process_material = move
	vapor.draw_pass_1 = quad
	vapor.position = Vector3(0, -0.13, -0.3)
	add_child(vapor)

func update(delta: float, outside: bool, frightened: bool):
	var speed := Vector2(player.velocity.x, player.velocity.z).length()
	var running := speed > 4.0
	effort = clampf(effort + delta * (0.25 if running else -0.12), 0.0, 1.0)
	walk += delta * speed * 2.1
	var step := Vector3(cos(walk) * 0.008, absf(sin(walk)) * 0.012, 0) * minf(speed / 3.0, 1.5)
	var puff := Vector3(0, sin(Time.get_ticks_msec() / 1000.0 * (1.6 + effort * 3.0)) * (0.003 + effort * 0.006), 0)
	right.position = right.position.lerp(Vector3(0.19, -0.16, -0.37) + step + puff, minf(delta * 12, 1))
	left.position = left.position.lerp(Vector3(-0.23, -0.2 - (0.0 if speed > 0.1 else 0.025), -0.36) - step * Vector3(1, -1, 1) + puff, minf(delta * 12, 1))
	right.rotation = Vector3(0.05, 0.1, 0)
	left.rotation = Vector3(0.22, -0.2, -0.25)
	lens.emission_enabled = torch.visible

	next_breath -= delta
	if next_breath <= 0:
		var hard := maxf(effort, 0.5 if frightened else 0.0)
		next_breath = lerpf(3.8, 1.25, hard)
		sound.pitch_scale = lerpf(0.9, 1.35, hard) * randf_range(0.96, 1.04)
		sound.volume_db = lerpf(-20.0, -4.0, hard)
		sound.play()
		if outside:   # la condensa esce con l'espiro
			get_tree().create_timer(0.65 / sound.pitch_scale).timeout.connect(vapor.restart)
