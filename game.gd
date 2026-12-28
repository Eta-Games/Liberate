extends Node3D

const HOUR := 45.0
const FOG_LAYER := 2    # visibile solo nelle telecamere
const BODY_LAYER := 4   # visibile solo a occhio nudo
const SPOTS := {
	"radura": Vector3(0, 0, -24), "ovest": Vector3(-17, 0, -15), "est": Vector3(17, 0, -15),
	"sx": Vector3(-11, 0, 0), "dx": Vector3(11, 0, 0), "fronte": Vector3(0, 0, -11),
	"porta_sx": Vector3(-4.9, 0, 0), "porta_dx": Vector3(4.9, 0, 0), "finestra": Vector3(0, 0, -4),
}
const ROUTES := [
	["radura", "ovest", "sx", "porta_sx"],
	["radura", "est", "dx", "porta_dx"],
	["radura", "fronte", "finestra"],
]
const CAMS := [["EDIFICIO", "radura"], ["CORTILE OVEST", "ovest"], ["CORTILE EST", "est"],
	["LATO SINISTRO", "sx"], ["LATO DESTRO", "dx"], ["DAVANTI", "fronte"]]

const HALF_OPEN := 0.8    # radianti (circa 45 gradi)
const FULL_OPEN := 1.66   # radianti (circa 95 gradi)

var closed := {"porta_sx": true, "porta_dx": true}
var hinges := {}
var door_tweens := {}
var peeking := ""         # porta socchiusa da cui si sta guardando fuori
var auto_walk := false    # il personaggio si muove da solo
var walk_tween: Tween
var peek_yaw := 0.0
var torch_before := false
var last_position := Vector3.ZERO
var foes: Array = []
var hud := Label.new()
var center := Label.new()
var static_fx := ColorRect.new()
var power := 100.0
var time := 0.0
var cam_index := 0
var watching := false
var over := false

const GEN := Vector3(19, 0, -11)
var sounds := {}
var tip := Label.new()
var step_wait := 0.0
var beat := 0.0
var glitch := 0.0
var smoke_texture: ImageTexture
var body := preload("res://viewmodel.gd").new()
var cam_panel := GridContainer.new()
var cam_buttons: Array[Button] = []
var cam_base: Array[float] = []

# la mappa è salvata in main.tscn: qui ci sono solo le regole del gioco
@onready var player: CharacterBody3D = $Player
@onready var camera: Camera3D = $Player/Occhi
@onready var torch: SpotLight3D = $Player/Occhi/Torcia
@onready var lamp: OmniLight3D = $Lampada
@onready var env: Environment = $Ambiente.environment
@onready var cams: Array[Node] = find_children("Cam?", "Camera3D", false)
@onready var doors := {"porta_sx": $PortaSx, "porta_dx": $PortaDx}

func _ready():
	for id in doors:
		make_hinge(id)
	foes = [make_foe(8.0), make_foe(30.0)]
	build_ui()
	body.player = player
	body.torch = torch
	body.smoke = smoke_texture
	camera.add_child(body)
	for c in cams:
		c.cull_mask &= ~body.LAYER
	for c in cams:
		cam_base.append(c.rotation.y)
	camera.make_current()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	for sound in find_children("Suono", "AudioStreamPlayer3D", true, false):
		sound.stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
		sound.stream.loop_end = int(sound.stream.get_length() * sound.stream.mix_rate)
		sound.play()
	for n in ["ambient", "step", "step_wood", "door", "click", "switch", "static", "heart", "scream", "knock"]:
		var p := AudioStreamPlayer.new()
		p.stream = stream(n, n in ["ambient", "static"])
		add_child(p)
		sounds[n] = p
	sounds.ambient.play()
	for foe in foes:
		emitter(foe.node, "whisper", 4.0)
	tip.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	tip.offset_top = -60
	tip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tip.add_theme_font_size_override("font_size", 22)
	center.get_parent().add_child(tip)

func mat(color: Color, _texture := "", glow := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	# la testa di thisMen resta pallida ma non abbagliante sotto la torcia
	m.albedo_color = color.darkened(0.45) if color.r == 0.75 else color
	if color.a < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if glow:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m

func part(parent: Node3D, mesh: Mesh, at: Vector3, material: Material, layer := 1) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.position = at
	node.material_override = material
	node.layers = layer
	parent.add_child(node)
	return node

func make_foe(delay: float) -> Dictionary:
	var foe := _base_make_foe(delay)
	var skin := mat(Color(0.1, 0.09, 0.09))
	for side in [-1, 1]:
		var arm := CapsuleMesh.new()
		arm.radius = 0.07
		arm.height = 1.25
		part(foe.node, arm, Vector3(0.38 * side, 0.95, 0), skin, BODY_LAYER).rotation.z = 0.12 * side
	return foe

func reset_foe(foe: Dictionary, delay: float):
	foe.route = randi() % ROUTES.size()
	foe.step = 0
	foe.wait = delay
	foe.lit = 0.0
	foe.node.position = SPOTS["radura"]

func build_ui():
	var layer := CanvasLayer.new()
	add_child(layer)
	var fx := ShaderMaterial.new()
	fx.shader = preload("res://crt.gdshader")
	static_fx.material = fx
	static_fx.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	static_fx.mouse_filter = Control.MOUSE_FILTER_IGNORE
	static_fx.hide()
	layer.add_child(static_fx)
	hud.position = Vector2(24, 16)
	hud.add_theme_font_size_override("font_size", 22)
	layer.add_child(hud)
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	center.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	center.add_theme_font_size_override("font_size", 64)
	layer.add_child(center)
	cam_panel.columns = 3
	cam_panel.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	cam_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	cam_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	cam_panel.offset_right = -24
	cam_panel.offset_bottom = -24
	for i in CAMS.size():
		var b := cam_button("CAM %d\n%s" % [i + 1, CAMS[i][0]])
		b.toggle_mode = true
		b.pressed.connect(select_cam.bind(i))
		cam_buttons.append(b)
	cam_button("ESCI").pressed.connect(set_watching.bind(false))
	cam_panel.hide()
	layer.add_child(cam_panel)

func cam_button(text: String) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(190, 62)
	b.focus_mode = Control.FOCUS_NONE
	var looks := {"normal": Color(0.02, 0.07, 0.04, 0.75), "hover": Color(0.08, 0.22, 0.13, 0.9), "pressed": Color(0.2, 0.5, 0.28, 0.95)}
	for state in looks:
		var box := StyleBoxFlat.new()
		box.bg_color = looks[state]
		box.border_color = Color(0.55, 0.9, 0.65, 0.8)
		box.set_border_width_all(2)
		b.add_theme_stylebox_override(state, box)
	cam_panel.add_child(b)
	return b

func select_cam(i: int):
	cam_index = i
	set_watching(true)

func set_watching(value: bool):
	var was := watching
	_base_set_watching(value)
	cam_panel.visible = watching
	for i in cam_buttons.size():
		cam_buttons[i].set_pressed_no_signal(i == cam_index)
	# col monitor aperto serve il puntatore per i pulsanti
	if watching:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif was:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	if sounds and (watching or was):
		sounds.switch.play()
		glitch = 1.0 if watching else 0.0
	env.volumetric_fog_density = 0.008 if watching else 0.025
	if sounds:
		sounds.static.playing = watching

# il cardine sta sul bordo opposto al pomello: la porta si apre verso fuori
func make_hinge(id: String):
	var door: Node3D = doors[id]
	var hinge := Node3D.new()
	hinge.position = Vector3(door.position.x, door.position.y, door.position.z - 0.825)
	add_child(hinge)
	door.reparent(hinge)
	hinges[id] = hinge

func swing(id: String, angle: float):
	closed[id] = angle == 0.0
	if door_tweens.has(id):
		door_tweens[id].kill()
	# mentre si muove non deve spingere o incastrare il giocatore
	var shapes: Array[Node] = doors[id].find_children("*", "CollisionShape3D", true, false)
	for shape in shapes:
		shape.disabled = true
	var tween := create_tween().set_trans(Tween.TRANS_SINE)
	tween.tween_property(hinges[id], "rotation:y", angle * signf(SPOTS[id].x), 0.6)
	tween.tween_callback(func():
		for shape in shapes:
			shape.disabled = false)
	door_tweens[id] = tween
	sounds.door.play()

func walk_to(to: Vector3, yaw: float, seconds: float):
	auto_walk = true
	last_position = player.position
	var from_yaw := player.rotation.y
	walk_tween = create_tween().set_parallel().set_process_mode(Tween.TWEEN_PROCESS_PHYSICS)
	walk_tween.tween_property(player, "position", to, seconds)
	walk_tween.tween_property(camera, "rotation:x", 0.0, seconds)
	walk_tween.tween_method(func(t: float): player.rotation.y = lerp_angle(from_yaw, yaw, t), 0.0, 1.0, minf(seconds, 0.5))
	await walk_tween.finished
	auto_walk = false

# va alla porta, la socchiude e punta la torcia nello spiraglio
func peek(id: String):
	var side := signf(SPOTS[id].x)
	peek_yaw = atan2(-side * cos(0.15), -sin(0.15))
	await walk_to(Vector3(3.2 * side, player.position.y, 0.5), peek_yaw, 0.8)
	if over:
		return
	peeking = id
	torch_before = torch.visible
	torch.visible = power > 0
	# se thisMen è già lì, lascia il tempo di reagire
	for foe in foes:
		if ROUTES[foe.route][foe.step] == id:
			foe.wait = maxf(foe.wait, 3.0)
	swing(id, HALF_OPEN)

func go_back():
	swing(peeking, 0.0)
	peeking = ""
	torch.visible = torch_before and power > 0

func go_out():
	var id := peeking
	var side := signf(SPOTS[id].x)
	peeking = ""
	swing(id, FULL_OPEN)
	auto_walk = true
	await get_tree().create_timer(0.6).timeout
	if not over:
		walk_to(Vector3(5.6 * side, player.position.y, 0.2), atan2(-side, 0.0), 1.2)

# appena si è di nuovo dentro, le porte aperte si richiudono da sole
func close_behind():
	if peeking != "" or auto_walk or outside() or absf(player.position.x) > 3.6:
		return
	for id in closed:
		if not closed[id]:
			swing(id, 0.0)

# con la porta aperta thisMen si mette nello spiraglio, non dentro l'anta
func foe_target(id: String) -> Vector3:
	return SPOTS[id] + (Vector3(0.1, 0, 0.55) if closed.has(id) and not closed[id] else Vector3.ZERO)

func update_foe(foe: Dictionary, delta: float):
	var node: Node3D = foe.node
	var flat := player.position * Vector3(1, 0, 1)
	var away := node.position.distance_to(flat)
	# la torcia puntata addosso lo scaccia
	var aim := camera.global_position.direction_to(node.position + Vector3(0, 1.5, 0))
	if torch.visible and away < 12 and aim.dot(-camera.global_basis.z) > 0.94:
		foe.lit += delta
		if foe.lit > 2.0:
			reset_foe(foe, randf_range(10, 16))
			return
	if outside() and away < 10:
		node.position = node.position.move_toward(flat, (2.0 + time / HOUR * 0.15) * delta)
		node.rotation.y = atan2(flat.x - node.position.x, flat.z - node.position.z)
		if away < 1.1:
			jumpscare(foe)
		return
	# lontano dalla baracca thisMen compare nei dintorni, mai troppo vicino, e arriva a piedi
	if flat.length() > 32:
		if away > 25 and randf() < delta * 0.2:
			node.position = flat + Vector3.FORWARD.rotated(Vector3.UP, randf() * TAU) * randf_range(14, 18)
		node.position = node.position.move_toward(flat, 1.6 * delta)
		node.rotation.y = atan2(flat.x - node.position.x, flat.z - node.position.z)
		return
	var route: Array = ROUTES[foe.route]
	if foe.step == route.size() - 1:
		if outside():
			reset_foe(foe, randf_range(8, 12))
			return
		if closed.get(route[foe.step], false) and not foe.get("knocked", false) and node.position.distance_to(SPOTS[route[foe.step]]) < 0.2:
			foe.knocked = true
			sounds.knock.play()
	else:
		foe.knocked = false
	_base_update_foe(foe, delta)

func stream(n: String, loop: bool) -> AudioStreamWAV:
	var s: AudioStreamWAV = load("res://assets/sfx/%s.wav" % n).duplicate()
	if loop:
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_end = int(s.get_length() * s.mix_rate)
	return s

func emitter(parent: Node3D, n: String, size: float):
	var p := AudioStreamPlayer3D.new()
	p.stream = stream(n, true)
	p.unit_size = size
	p.max_distance = 30
	p.autoplay = true
	parent.add_child(p)

func _base_make_foe(delay: float) -> Dictionary:
	var node := Node3D.new()
	add_child(node)
	var body := CapsuleMesh.new()
	body.radius = 0.28
	body.height = 1.7
	part(node, body, Vector3(0, 0.85, 0), mat(Color(0.12, 0.12, 0.13)), BODY_LAYER)
	var head := SphereMesh.new()
	head.radius = 0.27
	head.height = 0.6
	part(node, head, Vector3(0, 1.85, 0), mat(Color(0.75, 0.73, 0.7)), BODY_LAYER)
	var eye := SphereMesh.new()
	eye.radius = 0.04
	eye.height = 0.08
	# occhi sul lato +z, che viene ruotato verso la casetta
	for x in [-0.1, 0.1]:
		part(node, eye, Vector3(x, 1.9, 0.25), mat(Color.WHITE, "", true), BODY_LAYER)
	node.add_child(make_smoke())
	var foe := {"node": node, "route": 0, "step": 0, "wait": delay, "lit": 0.0}
	reset_foe(foe, delay)
	return foe

func make_smoke() -> GPUParticles3D:
	# sbuffo morbido e irregolare, generato una volta sola
	if not smoke_texture:
		var noise := FastNoiseLite.new()
		noise.frequency = 0.025
		noise.fractal_octaves = 5
		var image := Image.create_empty(256, 256, false, Image.FORMAT_RGBA8)
		for y in 256:
			for x in 256:
				var n := noise.get_noise_2d(x, y) * 0.5 + 0.5
				var edge := 1.0 - Vector2(x - 127.5, y - 127.5).length() / 127.5 - (0.5 - n) * 0.7
				var a := clampf(edge * 1.5, 0.0, 1.0) * smoothstep(0.25, 0.75, n)
				image.set_pixel(x, y, Color(1, 1, 1, a))
		image.generate_mipmaps()
		smoke_texture = ImageTexture.create_from_image(image)
	var draw := StandardMaterial3D.new()
	draw.albedo_texture = smoke_texture
	draw.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	draw.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	draw.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	draw.billboard_keep_scale = true
	draw.particles_anim_h_frames = 1
	draw.particles_anim_v_frames = 1
	draw.vertex_color_use_as_albedo = true
	draw.proximity_fade_enabled = true
	draw.proximity_fade_distance = 0.4
	var fade := Gradient.new()
	fade.offsets = PackedFloat32Array([0.0, 0.2, 0.6, 1.0])
	fade.colors = PackedColorArray([Color(0.34, 0.36, 0.39, 0), Color(0.36, 0.38, 0.42, 0.22), Color(0.22, 0.24, 0.27, 0.14), Color(0.12, 0.13, 0.15, 0)])
	var ramp := GradientTexture1D.new()
	ramp.gradient = fade
	var grow := Curve.new()
	grow.add_point(Vector2(0, 0.45))
	grow.add_point(Vector2(1, 1.0))
	var size := CurveTexture.new()
	size.curve = grow
	var move := ParticleProcessMaterial.new()
	move.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	move.emission_box_extents = Vector3(0.25, 0.8, 0.25)
	move.direction = Vector3.UP
	move.spread = 35.0
	move.initial_velocity_min = 0.05
	move.initial_velocity_max = 0.3
	move.gravity = Vector3(0, 0.08, 0)
	move.angle_min = -180.0
	move.angle_max = 180.0
	move.angular_velocity_min = -18.0
	move.angular_velocity_max = 18.0
	move.scale_min = 0.8
	move.scale_max = 1.4
	move.scale_curve = size
	move.color_ramp = ramp
	move.turbulence_enabled = true
	move.turbulence_noise_scale = 2.0
	move.turbulence_influence_min = 0.05
	move.turbulence_influence_max = 0.15
	var quad := QuadMesh.new()
	quad.size = Vector2(0.8, 0.8)
	quad.material = draw
	var smoke := GPUParticles3D.new()
	smoke.amount = 55
	smoke.lifetime = 3.0
	smoke.preprocess = 3.0
	smoke.local_coords = true
	smoke.process_material = move
	smoke.draw_pass_1 = quad
	smoke.draw_order = GPUParticles3D.DRAW_ORDER_VIEW_DEPTH
	smoke.position.y = 1.0
	smoke.layers = FOG_LAYER
	smoke.visibility_aabb = AABB(Vector3(-2, -2, -2), Vector3(4, 5, 4))
	return smoke

func _base_set_watching(value: bool):
	watching = value and power > 0
	static_fx.visible = watching
	env.ambient_light_energy = 3.5 if watching else 0.35
	env.fog_density = 0.012 if watching else 0.025
	if watching:
		cams[cam_index].make_current()
	else:
		camera.make_current()

func spot() -> String:
	var p := player.position * Vector3(1, 0, 1)
	for id in closed:
		if p.distance_to(Vector3(4.1 * signf(SPOTS[id].x), 0, 0)) < 1.6:
			return id
	if p.distance_to(Vector3(0, 0, -0.3)) < 1.8:
		return "pc"
	return "gen" if p.distance_to(GEN) < 2.2 else ""

func outside() -> bool:
	return absf(player.position.x) > 4.2 or absf(player.position.z) > 3.2

func _unhandled_input(event):
	if event is InputEventKey and event.pressed and not event.echo:
		var key: int = event.physical_keycode
		if key == KEY_ESCAPE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		elif over:
			if key == KEY_R:
				get_tree().reload_current_scene()
		elif watching:
			if key == KEY_E or key == KEY_SPACE:
				set_watching(false)
			elif key >= KEY_1 and key <= KEY_6:
				cam_index = key - KEY_1
				set_watching(true)
		elif auto_walk:
			return
		elif peeking != "" and key == KEY_E:
			go_out()
		elif peeking != "" and (key == KEY_Q or key == KEY_S):
			go_back()
		elif key == KEY_F and power > 0:
			torch.visible = not torch.visible
			sounds.click.play()
		elif key == KEY_E:
			if spot() == "pc":
				set_watching(true)
			elif closed.has(spot()):
				if not outside():
					peek(spot())
				elif closed[spot()]:
					swing(spot(), FULL_OPEN)
	elif event is InputEventMouseButton and event.pressed and not watching:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not watching and not over and not auto_walk:
		player.rotate_y(-event.relative.x * 0.003)
		camera.rotation.x = clampf(camera.rotation.x - event.relative.y * 0.003, -1.3, 1.3)
		if peeking != "":
			# dalla porta socchiusa si muove solo di poco testa e torcia
			player.rotation.y = peek_yaw + clampf(angle_difference(peek_yaw, player.rotation.y), -0.35, 0.35)
			camera.rotation.x = clampf(camera.rotation.x, -0.5, 0.4)

func _physics_process(delta):
	var move := Vector2.ZERO
	if not watching and not over and not auto_walk and peeking == "":
		move.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
		move.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	var run := Input.is_physical_key_pressed(KEY_SHIFT)
	player.velocity = player.basis * Vector3(move.x, 0, move.y).normalized() * (5.0 if run else 2.8)
	if auto_walk:
		player.velocity = (player.position - last_position) / delta
		last_position = player.position
		move = Vector2(player.velocity.x, player.velocity.z).limit_length(1)
		run = false
	else:
		player.move_and_slide()
	step_wait -= delta
	if move != Vector2.ZERO and step_wait <= 0:
		step_wait = 0.3 if run else 0.5
		var step_sound: AudioStreamPlayer = sounds.step if outside() else sounds.step_wood
		step_sound.pitch_scale = randf_range(0.88, 1.12)
		step_sound.play()

func _base_update_foe(foe: Dictionary, delta: float):
	var route: Array = ROUTES[foe.route]
	var id: String = route[foe.step]
	var node: Node3D = foe.node
	var target := foe_target(id)
	node.position = node.position.move_toward(target, 4.0 * delta)
	node.rotation.y = atan2(-node.position.x, 1.1 - node.position.z)
	if node.position.distance_to(target) > 0.1:
		return
	foe.wait -= delta
	if id == "finestra" and torch.visible:
		var to_foe := camera.global_position.direction_to(node.position + Vector3(0, 1.6, 0))
		if to_foe.dot(-camera.global_transform.basis.z) > 0.93:
			foe.lit += delta
			if foe.lit > 1.5:
				reset_foe(foe, randf_range(8, 14))
				return
	if foe.wait > 0:
		return
	if foe.step < route.size() - 1:
		# a volte thisMen si teletrasporta su un altro sentiero
		if foe.step > 0 and randf() < 0.12:
			foe.route = randi() % ROUTES.size()
			foe.step = 1
			node.position = SPOTS[ROUTES[foe.route][1]]
		else:
			foe.step += 1
		var last: bool = foe.step == ROUTES[foe.route].size() - 1
		var speedup := time / HOUR * 0.7
		foe.wait = 6.0 - speedup * 0.4 if last else randf_range(7, 12) - speedup
	elif closed.get(id, false):
		reset_foe(foe, randf_range(6, 12))
	else:
		jumpscare(foe)

func jumpscare(foe: Dictionary):
	over = true
	peeking = ""
	if walk_tween:
		walk_tween.kill()
	set_watching(false)
	torch.visible = true
	camera.rotation.x = 0
	var at := player.position - player.basis.z * 0.75
	foe.node.position = Vector3(at.x, -0.2, at.z)
	foe.node.rotation.y = player.rotation.y
	center.text = "thisMen ti ha preso\n[R] riprova"
	center.modulate = Color(1, 0.25, 0.2)
	tip.text = ""
	sounds.scream.play()

func update_cams(delta: float):
	# le telecamere oscillano lentamente, ognuna con la sua fase
	var now := Time.get_ticks_msec() / 1000.0
	for i in cams.size():
		cams[i].rotation.y = cam_base[i] + sin(now * 0.35 + i * 1.7) * 0.3
	glitch = maxf(glitch - delta * 3.5, 0.0)
	static_fx.material.set_shader_parameter("glitch", glitch)

func _process(delta):
	if over:
		return
	time += delta
	update_cams(delta)
	if time >= HOUR * 6:
		over = true
		set_watching(false)
		center.text = "6:00\nSei sopravvissuto\n[R] rigioca"
		return
	var use := 1
	for on in [torch.visible, watching]:
		use += int(on)
	var at := spot()
	var refuel := at == "gen" and Input.is_physical_key_pressed(KEY_E)
	if refuel:
		power = minf(power + 7 * delta, 100)
		lamp.visible = true
	elif power > 0:
		power = maxf(power - delta * (0.15 + 0.22 * (use - 1)), 0)
		if power == 0:
			lamp.visible = false
			torch.visible = false
			set_watching(false)
	close_behind()
	var closest := 99.0
	for foe in foes:
		update_foe(foe, delta)
		if over:
			return
		closest = minf(closest, foe.node.position.distance_to(player.position))
	body.update(delta, outside(), closest < 12)
	beat -= delta
	if closest < 12 and beat <= 0:
		beat = clampf(closest / 8, 0.45, 1.5)
		sounds.heart.play()
	var hour := int(time / HOUR)
	hud.text = "%d:00    Energia %d%%    Consumo %s" % [12 if hour == 0 else hour, ceili(power), "|".repeat(use)]
	if watching:
		var clock := int(time / HOUR * 3600)
		hud.text += "\n%s REC   CAM %d - %s   %02d:%02d:%02d" % ["●" if int(time * 2) % 2 == 0 else "  ", cam_index + 1, CAMS[cam_index][0], (clock / 3600) if clock >= 3600 else 12, clock / 60 % 60, clock % 60]
		tip.text = ""
	else:
		var hints := {"pc": "[E] telecamere", "porta_sx": "[E] porta", "porta_dx": "[E] porta", "gen": "Tieni [E] per ricaricare"}
		tip.text = hints.get(at, "WASD muovi   Shift corri   F torcia")
		if closed.has(at) and outside():
			tip.text = "[E] apri la porta" if closed[at] else ""
		if peeking != "":
			tip.text = "[E] esci   [Q] torna dentro"
		elif auto_walk:
			tip.text = ""
