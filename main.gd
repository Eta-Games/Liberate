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
const CAMS := [["RADURA", "radura"], ["SENTIERO OVEST", "ovest"], ["SENTIERO EST", "est"],
	["LATO SINISTRO", "sx"], ["LATO DESTRO", "dx"], ["DAVANTI", "fronte"]]

var camera := Camera3D.new()
var torch := SpotLight3D.new()
var lamp := OmniLight3D.new()
var env := Environment.new()
var cams: Array[Camera3D] = []
var doors := {"porta_sx": null, "porta_dx": null}
var closed := {"porta_sx": false, "porta_dx": false}
var foes: Array = []
var hud := Label.new()
var center := Label.new()
var static_fx := ColorRect.new()
var power := 100.0
var time := 0.0
var cam_index := 0
var watching := false
var over := false

func _ready():
	build_environment()
	build_office()
	build_forest()
	build_cameras()
	build_ui()
	foes = [make_foe(8.0), make_foe(30.0)]
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func mat(color: Color, texture := "", glow := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	if texture:
		m.albedo_texture = load("res://assets/textures/%s.jpg" % texture)
		m.normal_enabled = true
		m.normal_texture = load("res://assets/textures/%s_n.jpg" % texture)
		m.uv1_triplanar = true
		m.uv1_world_triplanar = true
		m.uv1_scale = Vector3.ONE / 3.0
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

func box(at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return part(self, mesh, at, material)

func build_environment():
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.01, 0.015, 0.03)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.25, 0.3, 0.42)
	env.ambient_light_energy = 0.35
	env.fog_enabled = true
	env.fog_light_color = Color(0.01, 0.015, 0.03)
	env.fog_density = 0.025
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)
	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-55, 30, 0)
	moon.light_color = Color(0.55, 0.65, 0.9)
	moon.light_energy = 0.25
	moon.shadow_enabled = true
	add_child(moon)

func build_office():
	var wall := mat(Color(0.7, 0.68, 0.62), "wall")
	box(Vector3(0, -0.1, 0), Vector3(8.4, 0.2, 6.4), mat(Color(0.6, 0.55, 0.5), "floor"))
	box(Vector3(0, 3.3, 0), Vector3(8.4, 0.2, 6.4), mat(Color(0.4, 0.38, 0.36), "ceiling"))
	box(Vector3(0, 1.6, 3.1), Vector3(8.4, 3.2, 0.2), wall)
	# parete frontale con la finestra
	box(Vector3(0, 0.5, -3.1), Vector3(8.4, 1.0, 0.2), wall)
	box(Vector3(0, 2.85, -3.1), Vector3(8.4, 0.7, 0.2), wall)
	for side in [-1, 1]:
		box(Vector3(3.0 * side, 1.75, -3.1), Vector3(2.4, 1.5, 0.2), wall)
		# pareti laterali con il vano porta
		box(Vector3(4.1 * side, 1.6, -1.95), Vector3(0.2, 3.2, 2.3), wall)
		box(Vector3(4.1 * side, 1.6, 1.95), Vector3(0.2, 3.2, 2.3), wall)
		box(Vector3(4.1 * side, 2.85, 0), Vector3(0.2, 0.7, 1.6), wall)
	box(Vector3(0, 1.75, -3.1), Vector3(0.08, 1.5, 0.08), mat(Color(0.1, 0.07, 0.05)))
	box(Vector3(0, 0.75, -0.2), Vector3(2.4, 0.1, 0.9), mat(Color(0.25, 0.15, 0.08)))
	doors["porta_sx"] = box(Vector3(-4.1, 3.7, 0), Vector3(0.25, 2.5, 1.65), mat(Color(0.3, 0.32, 0.34)))
	doors["porta_dx"] = box(Vector3(4.1, 3.7, 0), Vector3(0.25, 2.5, 1.65), mat(Color(0.3, 0.32, 0.34)))
	lamp.position = Vector3(0, 2.8, 0.5)
	lamp.light_color = Color(1, 0.75, 0.45)
	lamp.light_energy = 0.9
	lamp.omni_range = 5.5
	lamp.shadow_enabled = true
	add_child(lamp)
	camera.position = Vector3(0, 1.55, 1.1)
	camera.cull_mask = 0xFFFFF & ~FOG_LAYER
	add_child(camera)
	torch.spot_range = 16
	torch.spot_angle = 22
	torch.light_energy = 5
	torch.shadow_enabled = true
	torch.visible = false
	camera.add_child(torch)

func near_path(p: Vector3) -> bool:
	if absf(p.x) < 8 and absf(p.z) < 7:
		return true
	for route in ROUTES:
		for i in route.size() - 1:
			var q := Geometry3D.get_closest_point_to_segment(p, SPOTS[route[i]], SPOTS[route[i + 1]])
			if p.distance_to(q) < 2.5:
				return true
	for c in CAMS:
		if p.distance_to(SPOTS[c[1]]) < 6.0:
			return true
	return false

func scatter(mesh: Mesh, material: Material, points: Array, height: float):
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = points.size()
	for i in points.size():
		multi.set_instance_transform(i, Transform3D(Basis(), points[i] + Vector3(0, height, 0)))
	var node := MultiMeshInstance3D.new()
	node.multimesh = multi
	node.material_override = material
	add_child(node)

func build_forest():
	var ground := PlaneMesh.new()
	ground.size = Vector2(100, 100)
	part(self, ground, Vector3(0, -0.22, 0), mat(Color(0.07, 0.1, 0.06)))
	var points := []
	var rng := RandomNumberGenerator.new()
	rng.seed = 1987
	while points.size() < 450:
		var p := Vector3(rng.randf_range(-40, 40), 0, rng.randf_range(-45, 25))
		if not near_path(p):
			points.append(p)
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.15
	trunk.bottom_radius = 0.3
	trunk.height = 3.0
	var crown := CylinderMesh.new()
	crown.top_radius = 0.0
	crown.bottom_radius = 1.6
	crown.height = 4.5
	scatter(trunk, mat(Color(0.18, 0.11, 0.06)), points, 1.3)
	scatter(crown, mat(Color(0.05, 0.14, 0.08)), points, 4.6)

func build_cameras():
	for c in CAMS:
		var target: Vector3 = SPOTS[c[1]]
		var cam := Camera3D.new()
		var back := Vector3(2.5, 3.2, 4.5)
		if c[1] == "sx":
			back = Vector3(-4, 3.2, 3)
		elif c[1] == "dx":
			back = Vector3(4, 3.2, 3)
		cam.position = target + back
		cam.cull_mask = 0xFFFFF & ~BODY_LAYER
		add_child(cam)
		cam.look_at(target + Vector3(0, 1, 0))
		cams.append(cam)

func make_foe(delay: float) -> Dictionary:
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
	var puff := SphereMesh.new()
	puff.radius = 0.55
	puff.height = 1.1
	for i in 7:
		var offset := Vector3(randf_range(-0.4, 0.4), 0.3 + i * 0.27, randf_range(-0.4, 0.4))
		part(node, puff, offset, mat(Color(0.9, 0.93, 1, 0.22), "", true), FOG_LAYER)
	var foe := {"node": node, "route": 0, "step": 0, "wait": delay, "lit": 0.0}
	reset_foe(foe, delay)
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
	var shader := Shader.new()
	shader.code = """shader_type canvas_item;
void fragment() {
	float n = fract(sin(dot(floor(FRAGCOORD.xy / 3.0) + floor(TIME * 20.0), vec2(12.9898, 78.233))) * 43758.5453);
	float line = step(0.5, fract(FRAGCOORD.y / 4.0));
	COLOR = vec4(vec3(n * 0.6, n, n * 0.6), 0.07 + line * 0.05);
}"""
	var fx := ShaderMaterial.new()
	fx.shader = shader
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

func set_watching(value: bool):
	watching = value and power > 0
	static_fx.visible = watching
	env.ambient_light_energy = 3.5 if watching else 0.35
	env.fog_density = 0.012 if watching else 0.025
	if watching:
		cams[cam_index].make_current()
	else:
		camera.make_current()

func toggle_door(id: String):
	if power <= 0:
		return
	closed[id] = not closed[id]
	create_tween().tween_property(doors[id], "position:y", 1.25 if closed[id] else 3.7, 0.25)

func _unhandled_input(event):
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_ESCAPE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		elif over:
			if event.physical_keycode == KEY_R:
				get_tree().reload_current_scene()
		elif event.physical_keycode == KEY_A:
			toggle_door("porta_sx")
		elif event.physical_keycode == KEY_D:
			toggle_door("porta_dx")
		elif event.physical_keycode == KEY_SPACE:
			set_watching(not watching)
		elif event.physical_keycode >= KEY_1 and event.physical_keycode <= KEY_6:
			cam_index = event.physical_keycode - KEY_1
			if watching:
				set_watching(true)
	elif event is InputEventMouseButton and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not watching and not over:
		camera.rotation.y = clampf(camera.rotation.y - event.relative.x * 0.003, -1.9, 1.9)
		camera.rotation.x = clampf(camera.rotation.x - event.relative.y * 0.003, -0.8, 0.6)

func update_foe(foe: Dictionary, delta: float):
	var route: Array = ROUTES[foe.route]
	var id: String = route[foe.step]
	var node: Node3D = foe.node
	node.position = node.position.move_toward(SPOTS[id], 4.0 * delta)
	node.rotation.y = atan2(-node.position.x, 1.1 - node.position.z)
	if node.position.distance_to(SPOTS[id]) > 0.1:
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
	set_watching(false)
	torch.visible = true
	camera.rotation = Vector3.ZERO
	foe.node.position = camera.position + Vector3(0, -1.75, -0.8)
	foe.node.rotation.y = 0
	center.text = "thisMen ti ha preso\n[R] riprova"
	center.modulate = Color(1, 0.25, 0.2)

func _process(delta):
	if over:
		return
	time += delta
	if time >= HOUR * 6:
		over = true
		set_watching(false)
		center.text = "6:00\nSei sopravvissuto\n[R] rigioca"
		return
	torch.visible = power > 0 and not watching and (Input.is_physical_key_pressed(KEY_F) or Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT))
	var use := 1
	for on in [torch.visible, watching, closed["porta_sx"], closed["porta_dx"]]:
		use += int(on)
	if power > 0:
		power -= delta * (0.12 + 0.22 * (use - 1))
		if power <= 0:
			power = 0
			for id in closed:
				closed[id] = false
				doors[id].position.y = 3.7
			lamp.visible = false
			set_watching(false)
	for foe in foes:
		update_foe(foe, delta)
		if over:
			return
	var hour := int(time / HOUR)
	hud.text = "%d:00    Energia %d%%    Consumo %s" % [12 if hour == 0 else hour, ceili(power), "|".repeat(use)]
	if watching:
		hud.text += "\nCAM %d - %s\n[1-6] cambia   [SPAZIO] chiudi" % [cam_index + 1, CAMS[cam_index][0]]
	else:
		hud.text += "\n[A]/[D] porte   [F] torcia   [SPAZIO] telecamere"
