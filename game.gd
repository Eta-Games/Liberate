extends "res://main.gd"

const GEN := Vector3(19, 0, -11)
var player := CharacterBody3D.new()
var sounds := {}
var tip := Label.new()
var step_wait := 0.0
var beat := 0.0

func _ready():
	super()
	for n in ["ambient", "step", "door", "click", "static", "heart", "scream", "knock"]:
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

func pbr(n: String, scale := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = load("res://assets/gen/%s.png" % n)
	m.roughness = 0.9
	if n in ["needles", "grass"]:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	else:
		m.normal_enabled = true
		m.normal_texture = load("res://assets/gen/%s_n.png" % n)
		m.uv1_triplanar = true
		m.uv1_world_triplanar = true
		m.uv1_scale = Vector3.ONE * scale
	return m

func solid(parent: Node3D, shape: Shape3D, at := Vector3.ZERO):
	var body := StaticBody3D.new()
	var col := CollisionShape3D.new()
	col.shape = shape
	body.position = at
	body.add_child(col)
	parent.add_child(body)

func box(at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var node := super(at, size, material)
	var shape := BoxShape3D.new()
	shape.size = size
	solid(node, shape)
	return node

func build_environment():
	super()
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.ssao_enabled = true
	env.glow_enabled = true
	env.fog_density = 0.008
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.025

func build_office():
	super()
	var wood := pbr("planks")
	for side in [-1, 1]:
		var roof := box(Vector3(2.2 * side, 4.0, 0), Vector3(4.9, 0.15, 7.0), wood)
		roof.rotation.z = -0.27 * side
		box(Vector3(4.25 * side, 1.6, 3.2), Vector3(0.3, 3.3, 0.3), pbr("bark"))
		box(Vector3(4.25 * side, 1.6, -3.2), Vector3(0.3, 3.3, 0.3), pbr("bark"))
		# pulsante della porta
		box(Vector3(3.95 * side, 1.3, 1.1), Vector3(0.1, 0.25, 0.18), mat(Color(0.8, 0.1, 0.05), "", true))
	box(Vector3(0, 0.95, -0.3), Vector3(0.45, 0.28, 0.05), mat(Color(0.03, 0.18, 0.09), "", true))
	player.position = Vector3(0, 0, 1.2)
	add_child(player)
	var shape := CapsuleShape3D.new()
	shape.radius = 0.3
	shape.height = 1.7
	var col := CollisionShape3D.new()
	col.shape = shape
	col.position.y = 0.86
	player.add_child(col)
	camera.reparent(player, false)
	camera.position = Vector3(0, 1.6, 0)

func tree_mesh() -> ArrayMesh:
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.06
	trunk.bottom_radius = 0.28
	trunk.height = 7.0
	var mesh := ArrayMesh.new()
	var st := SurfaceTool.new()
	st.append_from(trunk, 0, Transform3D(Basis(), Vector3(0, 3.5, 0)))
	st.commit(mesh)
	mesh.surface_set_material(0, pbr("bark", 1.0))
	var quad := QuadMesh.new()
	st = SurfaceTool.new()
	for tier in 8:
		var width := 3.4 - tier * 0.37
		for i in 7:
			var basis := Basis(Vector3.UP, i * TAU / 7 + tier) * Basis(Vector3.RIGHT, -1.15)
			st.append_from(quad, 0, Transform3D(basis * Basis.from_scale(Vector3(width * 0.7, width, 1)), Vector3(0, 1.9 + tier * 0.72, 0) + basis.y * width * 0.4))
	st.commit(mesh)
	mesh.surface_set_material(1, pbr("needles"))
	return mesh

func spread(mesh: Mesh, points: Array, rng: RandomNumberGenerator, material: Material = null):
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = points.size()
	for i in points.size():
		var basis := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * rng.randf_range(0.7, 1.3))
		multi.set_instance_transform(i, Transform3D(basis, points[i]))
	var node := MultiMeshInstance3D.new()
	node.multimesh = multi
	node.material_override = material
	add_child(node)

func build_forest():
	var rng := RandomNumberGenerator.new()
	rng.seed = 1987
	var plane := PlaneMesh.new()
	plane.size = Vector2(110, 110)
	part(self, plane, Vector3(0, -0.02, 0), pbr("ground", 0.35))
	solid(self, WorldBoundaryShape3D.new())
	var trees := []
	while trees.size() < 420:
		var p := Vector3(rng.randf_range(-40, 40), 0, rng.randf_range(-45, 30))
		if near_path(p) or p.distance_to(GEN) < 4:
			continue
		trees.append(p)
		var trunk := CylinderShape3D.new()
		trunk.radius = 0.3
		trunk.height = 4
		solid(self, trunk, p + Vector3(0, 2, 0))
	spread(tree_mesh(), trees, rng)
	var blade := QuadMesh.new()
	blade.size = Vector2(0.7, 0.45)
	blade.center_offset.y = 0.2
	var tufts := []
	while tufts.size() < 3000:
		var p := Vector3(rng.randf_range(-30, 30), 0, rng.randf_range(-35, 20))
		if absf(p.x) > 4.6 or absf(p.z) > 3.6:
			tufts.append(p)
	spread(blade, tufts, rng, pbr("grass"))
	var stone := SphereMesh.new()
	stone.radius = 0.5
	stone.height = 0.6
	stone.radial_segments = 8
	stone.rings = 4
	spread(stone, trees.slice(0, 70).map(func(p): return p + Vector3(1.1, 0.1, 0.6)), rng, pbr("rock"))
	# recinto ai confini della mappa
	for x in [-30, 30]:
		box(Vector3(x, 0.8, -7), Vector3(0.2, 1.6, 56), pbr("planks"))
	for z in [-35, 21]:
		box(Vector3(0, 0.8, z), Vector3(60, 1.6, 0.2), pbr("planks"))
	# generatore
	var engine := box(GEN + Vector3(0, 0.6, 0), Vector3(1.6, 1.2, 0.9), mat(Color(0.3, 0.22, 0.05)))
	emitter(engine, "gen", 3.0)
	var light := OmniLight3D.new()
	light.position = GEN + Vector3(0, 2.6, 0)
	light.light_color = Color(1, 0.7, 0.35)
	light.omni_range = 7
	add_child(light)
	box(GEN + Vector3(-1.2, 1.4, 0), Vector3(0.12, 2.8, 0.12), pbr("bark"))

func make_foe(delay: float) -> Dictionary:
	var foe := super(delay)
	var skin := mat(Color(0.1, 0.09, 0.09))
	for side in [-1, 1]:
		var arm := CapsuleMesh.new()
		arm.radius = 0.07
		arm.height = 1.25
		part(foe.node, arm, Vector3(0.38 * side, 0.95, 0), skin, BODY_LAYER).rotation.z = 0.12 * side
	return foe

func set_watching(value: bool):
	super(value)
	env.volumetric_fog_density = 0.008 if watching else 0.025
	if sounds:
		sounds.static.playing = watching

func toggle_door(id: String):
	if power > 0:
		super(id)
		sounds.door.play()

func spot() -> String:
	var p := player.position * Vector3(1, 0, 1)
	for id in closed:
		if p.distance_to(Vector3(3.9 * signf(SPOTS[id].x), 0, 1.1)) < 1.4:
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
		elif key == KEY_F and power > 0:
			torch.visible = not torch.visible
			sounds.click.play()
		elif key == KEY_E:
			if spot() == "pc":
				set_watching(true)
			elif closed.has(spot()):
				toggle_door(spot())
	elif event is InputEventMouseButton and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not watching and not over:
		player.rotate_y(-event.relative.x * 0.003)
		camera.rotation.x = clampf(camera.rotation.x - event.relative.y * 0.003, -1.3, 1.3)

func _physics_process(delta):
	var move := Vector2.ZERO
	if not watching and not over:
		move.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
		move.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	var run := Input.is_physical_key_pressed(KEY_SHIFT)
	player.velocity = player.basis * Vector3(move.x, 0, move.y).normalized() * (5.0 if run else 2.8)
	player.move_and_slide()
	step_wait -= delta
	if move != Vector2.ZERO and step_wait <= 0:
		step_wait = 0.3 if run else 0.5
		sounds.step.pitch_scale = randf_range(0.8, 1.2)
		sounds.step.play()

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
	var route: Array = ROUTES[foe.route]
	if foe.step == route.size() - 1:
		if outside():
			reset_foe(foe, randf_range(8, 12))
			return
		if closed.has(route[foe.step]) and not foe.get("knocked", false) and node.position.distance_to(SPOTS[route[foe.step]]) < 0.2:
			foe.knocked = true
			sounds.knock.play()
	else:
		foe.knocked = false
	super(foe, delta)

func jumpscare(foe: Dictionary):
	over = true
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

func _process(delta):
	if over:
		return
	time += delta
	if time >= HOUR * 6:
		over = true
		set_watching(false)
		center.text = "6:00\nSei sopravvissuto\n[R] rigioca"
		return
	var use := 1
	for on in [torch.visible, watching, closed.porta_sx, closed.porta_dx]:
		use += int(on)
	var at := spot()
	var refuel := at == "gen" and Input.is_physical_key_pressed(KEY_E)
	if refuel:
		power = minf(power + 7 * delta, 100)
		lamp.visible = true
	elif power > 0:
		power = maxf(power - delta * (0.15 + 0.22 * (use - 1)), 0)
		if power == 0:
			for id in closed:
				closed[id] = false
				doors[id].position.y = 3.7
			lamp.visible = false
			torch.visible = false
			set_watching(false)
	var closest := 99.0
	for foe in foes:
		update_foe(foe, delta)
		if over:
			return
		closest = minf(closest, foe.node.position.distance_to(player.position))
	beat -= delta
	if closest < 12 and beat <= 0:
		beat = clampf(closest / 8, 0.45, 1.5)
		sounds.heart.play()
	var hour := int(time / HOUR)
	hud.text = "%d:00    Energia %d%%    Consumo %s" % [12 if hour == 0 else hour, ceili(power), "|".repeat(use)]
	if watching:
		hud.text += "\nCAM %d - %s" % [cam_index + 1, CAMS[cam_index][0]]
		tip.text = "[1-6] cambia   [E] esci"
	else:
		var hints := {"pc": "[E] telecamere", "porta_sx": "[E] porta", "porta_dx": "[E] porta", "gen": "Tieni [E] per ricaricare"}
		tip.text = hints.get(at, "WASD muovi   Shift corri   F torcia")

func mat(color: Color, texture := "", glow := false) -> StandardMaterial3D:
	if texture:
		return pbr("planks")
	# la testa di thisMen resta pallida ma non abbagliante sotto la torcia
	return super(color.darkened(0.45) if color.r == 0.75 else color, "", glow)
