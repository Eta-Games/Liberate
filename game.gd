extends Node3D

const HOUR := 45.0
const DOOR_SIDE := {"porta_sx": -1.0, "porta_dx": 1.0}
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
var tower_map := preload("res://tower_map.gd").new()
var atmo := preload("res://atmosphere.gd").new()
var board := preload("res://board.gd").new()
var notebook := preload("res://notebook.gd").new()
var phone := preload("res://phone.gd").new()
var briefing := preload("res://briefing.gd").new()
var shop := preload("res://shop.gd").new()
var patchboard := preload("res://patchboard.gd").new()
var stations := {}   # id -> {node, ui, distance}
var station := ""    # postazione aperta
const BOARD_AT := Vector3(0, 1.65, 2.97)   # parete di fondo
var wall: Node3D
var map_panel: Node3D
var torch_at_board := false
var photo_count := 0
var shooting := false
var hud := Label.new()
var center := Label.new()
var static_fx := ColorRect.new()
var power := 100.0
var time := 0.0
var cam_index := 0
var watching := false
var over := false

const GEN := Vector3(19, 0, -11)
# scala interna verso la torre di osservazione
const LADDER := Vector3(2.1, 0, 2.35)
const DECK := 7.0
var sounds := {}
var tip := Label.new()
var step_wait := 0.0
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
@onready var telephone: Node3D = $Telefono
@onready var doors := {"porta_sx": $PortaSx, "porta_dx": $PortaDx}

func _ready():
	atmo.setup(env, $Luna)
	add_child(atmo)
	add_child(tower_map)
	map_panel = tower_map.build_wall()
	add_child(map_panel)
	for id in doors:
		make_hinge(id)
	smoke_texture = make_smoke_texture()
	add_child(board)
	add_child(notebook)
	phone.device = telephone
	stations = {"telefono": {"node": telephone, "ui": phone, "distance": 0.9},
		"briefing": {"node": $Briefing, "ui": briefing, "distance": 1.4},
		"negozio": {"node": $Negozio, "ui": shop, "distance": 1.6},
		"patch": {"node": $Centralino, "ui": patchboard, "distance": 1.2}}
	patchboard.device = $Centralino
	$Centralino.hide()   # compare solo dopo averlo comprato
	for id in stations:
		add_child(stations[id].ui)
	wall = board.build_wall()
	wall.position = BOARD_AT
	wall.rotation.y = PI
	add_child(wall)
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
	for n in ["ambient", "step", "step_wood", "door", "click", "switch", "static"]:
		var p := AudioStreamPlayer.new()
		p.stream = stream(n, n in ["ambient", "static"])
		add_child(p)
		sounds[n] = p
	sounds.ambient.play()
	tip.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	tip.offset_top = -60
	tip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tip.add_theme_font_size_override("font_size", 22)
	center.get_parent().add_child(tip)

# sbuffo morbido per la condensa del respiro
func make_smoke_texture() -> ImageTexture:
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
	return ImageTexture.create_from_image(image)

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
	tween.tween_property(hinges[id], "rotation:y", angle * DOOR_SIDE[id], 0.6)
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
	var side: float = DOOR_SIDE[id]
	peek_yaw = atan2(-side * cos(0.15), -sin(0.15))
	await walk_to(Vector3(3.2 * side, player.position.y, 0.5), peek_yaw, 0.8)
	if over:
		return
	peeking = id
	torch_before = torch.visible
	torch.visible = power > 0
	swing(id, HALF_OPEN)

func go_back():
	swing(peeking, 0.0)
	peeking = ""
	torch.visible = torch_before and power > 0

func go_out():
	var id := peeking
	var side: float = DOOR_SIDE[id]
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

func stream(n: String, loop: bool) -> AudioStreamWAV:
	var s: AudioStreamWAV = load("res://assets/sfx/%s.wav" % n).duplicate()
	if loop:
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_end = int(s.get_length() * s.mix_rate)
	return s

func _base_set_watching(value: bool):
	watching = value and power > 0
	static_fx.visible = watching
	env.ambient_light_energy = 3.5 if watching else 0.35
	env.fog_density = 0.012 if watching else 0.025
	if watching:
		cams[cam_index].make_current()
	else:
		camera.make_current()

# senza partita online il momento segue l'orologio della notte
func update_moment():
	var night := time / (HOUR * 6)
	atmo.moment = 0 if night < 0.05 else (1 if night < 0.34 else (2 if night < 0.67 else (3 if night < 0.92 else 4)))

func spot() -> String:
	var p := player.position * Vector3(1, 0, 1)
	if p.distance_to(LADDER) < 0.9:
		return "scala"
	if player.position.y > 1.0:
		return "mappa" if p.distance_to(Vector3(0, 0, -2.0)) < 1.3 else "torre"
	if absf(p.x - BOARD_AT.x) < 1.2 and p.z > 1.6 and p.z < 3.0:
		return "board"
	for id in stations:
		var node: Node3D = stations[id].node
		var front := node.position + node.basis.z * 0.6
		if node.visible and not outside() and p.distance_to(Vector3(front.x, 0, front.z)) < 0.9:
			return id
	for id in closed:
		if p.distance_to(Vector3(4.1 * DOOR_SIDE[id], 0, 0)) < 1.6:
			return id
	if p.distance_to(Vector3(0, 0, -0.3)) < 1.8:
		return "pc"
	return "gen" if p.distance_to(GEN) < 2.2 else ""

func outside() -> bool:
	return absf(player.position.x) > 4.2 or absf(player.position.z) > 3.2

# TAB: il taccuino, l'unica cosa che si usa ovunque
func _input(event):
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	var key: int = event.physical_keycode
	if key == KEY_TAB:
		if not over and not auto_walk and not tower_map.visible and station == "":
			toggle_notebook()
	elif notebook.visible:
		if key == KEY_ESCAPE:
			toggle_notebook()
		elif key == KEY_A or key == KEY_LEFT:
			notebook.turn(-1)
		elif key == KEY_D or key == KEY_RIGHT:
			notebook.turn(1)
	elif board.visible and key == KEY_ESCAPE:
		toggle_board()
	else:
		return
	get_viewport().set_input_as_handled()

func toggle_notebook():
	if notebook.visible:
		notebook.hide()
	else:
		if watching:
			set_watching(false)
		notebook.open()
	free_mouse(notebook.visible or board.visible)

func toggle_board():
	if board.visible:
		close_board()
	else:
		use_board()

func close_board():
	board.close()
	leave_panel()
	free_mouse(notebook.visible)

func free_mouse(value: bool):
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if value else Input.MOUSE_MODE_CAPTURED

# ci si avvicina e la visuale si sposta lasciando il pannello a sinistra del menu.
# "panel" è la bacheca o la mappa; ritorna il rettangolo che occupa sullo schermo
func approach(panel: CanvasLayer, node: Node3D, yaw: float) -> Rect2:
	var screen := get_viewport().get_visible_rect().size
	var half_view := tan(deg_to_rad(camera.fov / 2))
	# pixel per metro: il pannello deve stare nello spazio a sinistra del menu
	var scale_px := minf(screen.y / (2.1 * half_view), (screen.x - panel.MENU_WIDTH - 20) / 1.95)
	var distance: float = screen.y / (2 * half_view * scale_px) + 0.02
	torch_at_board = torch.visible
	torch.visible = false
	body.hide()
	var front := node.global_position + node.global_basis.z * distance
	await walk_to(Vector3(front.x, player.position.y, front.z), yaw, 0.8)
	if over:
		body.show()
		return Rect2()
	auto_walk = true
	var tween := create_tween().set_trans(Tween.TRANS_SINE)
	tween.tween_property(camera, "h_offset", panel.MENU_WIDTH / 2 / scale_px, 0.4)
	await tween.finished
	auto_walk = false
	if over:
		leave_panel()
		return Rect2()
	var half: Vector2 = panel.SURFACE / 2
	var from := camera.unproject_position(node.to_global(Vector3(-half.x, half.y, 0.02)))
	var to := camera.unproject_position(node.to_global(Vector3(half.x, -half.y, 0.02)))
	return Rect2(from, to - from)

func leave_panel():
	body.show()
	torch.visible = torch_at_board and power > 0
	create_tween().set_trans(Tween.TRANS_SINE).tween_property(camera, "h_offset", 0.0, 0.3)

func use_board():
	var rect := await approach(board, wall, PI)
	if rect.has_area():
		board.open(rect)
		free_mouse(true)

# come bacheca e mappa: ci si avvicina e il menu compare a destra
func use_station(id: String):
	var node: Node3D = stations[id].node
	var distance: float = stations[id].distance
	var screen := get_viewport().get_visible_rect().size
	var scale_px := screen.y / (2 * distance * tan(deg_to_rad(camera.fov / 2)))
	torch_at_board = torch.visible
	torch.visible = false
	body.hide()
	var normal := node.global_basis.z
	var front := node.global_position + normal * distance
	await walk_to(Vector3(front.x, player.position.y, front.z), atan2(normal.x, normal.z), 0.8)
	if over:
		body.show()
		return
	create_tween().set_trans(Tween.TRANS_SINE).tween_property(camera, "h_offset", stations[id].ui.width / 2 / scale_px, 0.4)
	station = id
	stations[id].ui.open()
	free_mouse(true)

func close_station():
	stations[station].ui.close()
	station = ""
	leave_panel()
	free_mouse(notebook.visible)

# foto-prova: quello che vedi, senza scritte, finisce tra le foto del tabellone
func take_photo():
	shooting = true
	hud.hide()
	tip.hide()
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	hud.show()
	tip.show()
	shooting = false
	if image:
		image.resize(384, 216)
		photo_count += 1
		board.add_photo(ImageTexture.create_from_image(image), "Foto %d" % photo_count)
		sounds.click.play()

# sale o scende la scala: si avvicina, fa la salita e si stacca dai pioli
func climb():
	var up := player.position.y < 1.0
	var from := 0.0 if up else DECK
	var to := DECK if up else 0.0
	await walk_to(Vector3(LADDER.x, from, LADDER.z), PI, 0.5)
	sounds.step_wood.play()
	await walk_to(Vector3(LADDER.x, to, LADDER.z), PI, 3.0)
	await walk_to(Vector3(LADDER.x, to, 1.6), 0.0, 0.6)

func use_map():
	var rect := await approach(tower_map, map_panel, 0.0)
	if rect.has_area():
		tower_map.open(rect)
		free_mouse(true)

func close_map():
	tower_map.close()
	leave_panel()
	free_mouse(notebook.visible)

func _unhandled_input(event):
	if notebook.visible:
		return
	if station != "":
		if event is InputEventKey and event.pressed and not event.echo:
			var pressed: int = event.physical_keycode
			if pressed in [KEY_E, KEY_ESCAPE]:
				close_station()
			elif station == "telefono" and phone.call != null and pressed == KEY_Y and phone.call.incoming:
				phone.command("accept")
			elif station == "telefono" and phone.call != null and pressed == KEY_N:
				phone.command("hang")
			elif station == "telefono" and phone.call != null and pressed == KEY_M and not phone.call.incoming:
				phone.command("mute")
		return
	if tower_map.visible:
		if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode in [KEY_E, KEY_ESCAPE]:
			close_map()
		return
	if board.visible:
		if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_E:
			toggle_board()
		return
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
		elif key == KEY_C and not shooting:
			take_photo()
		elif peeking != "" and key == KEY_E:
			go_out()
		elif peeking != "" and (key == KEY_Q or key == KEY_S):
			go_back()
		elif key == KEY_F and power > 0:
			torch.visible = not torch.visible
			sounds.click.play()
		elif key == KEY_E:
			if spot() == "scala":
				climb()
			elif spot() == "mappa":
				use_map()
			elif spot() == "board":
				use_board()
			elif stations.has(spot()):
				use_station(spot())
			elif spot() == "pc":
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
	if not watching and not over and not auto_walk and peeking == "" and not board.visible and not notebook.visible and not tower_map.visible and station == "":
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
		if board.visible:
			close_board()
		notebook.hide()
		if tower_map.visible:
			close_map()
		if station != "":
			close_station()
		center.text = "6:00\nSei sopravvissuto\n[R] rigioca"
		return
	var use := 1
	for on in [torch.visible, watching]:
		use += int(on)
	var at := spot()
	var refuel := at == "gen" and not board.visible and not notebook.visible and Input.is_physical_key_pressed(KEY_E)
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
	body.update(delta, outside(), false)
	var hour := int(time / HOUR)
	update_moment()
	hud.text = "%d:00    Energia %d%%    Consumo %s" % [12 if hour == 0 else hour, ceili(power), "|".repeat(use)]
	if watching:
		var clock := int(time / HOUR * 3600)
		hud.text += "\n%s REC   CAM %d - %s   %02d:%02d:%02d" % ["●" if int(time * 2) % 2 == 0 else "  ", cam_index + 1, CAMS[cam_index][0], (clock / 3600) if clock >= 3600 else 12, clock / 60 % 60, clock % 60]
		tip.text = ""
	else:
		var hints := {"board": "[E] bacheca delle prove", "pc": "[E] telecamere", "porta_sx": "[E] porta", "porta_dx": "[E] porta", "gen": "Tieni [E] per ricaricare", "mappa": "[E] mappa", "telefono": "[E] telefono", "briefing": "[E] briefing", "negozio": "[E] negozio", "patch": "[E] patch-link",
			"scala": "[E] scendi" if player.position.y > 1.0 else "[E] sali sulla torre"}
		tip.text = hints.get(at, "WASD muovi   Shift corri   F torcia   C foto   TAB taccuino")
		if closed.has(at) and outside():
			tip.text = "[E] apri la porta" if closed[at] else ""
		if board.visible or tower_map.visible or station != "":
			tip.text = ""
		elif peeking != "":
			tip.text = "[E] esci   [Q] torna dentro"
		elif auto_walk:
			tip.text = ""
		elif phone.ringing() and at != "telefono":
			tip.text = "Il telefono squilla"
