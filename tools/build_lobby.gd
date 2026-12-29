extends SceneTree
# Ricrea lobby.tscn (poi si modifica a mano nell'editor): godot --headless -s tools/build_lobby.gd
var scene := Node3D.new()

func add(node: Node, parent: Node, id: String) -> Node:
	node.name = id
	parent.add_child(node)
	node.owner = scene
	return node

func textured(name: String) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_texture = load("res://assets/gen/%s.jpg" % name)
	material.normal_enabled = true
	material.normal_texture = load("res://assets/gen/%s_n.png" % name)
	material.roughness_texture = load("res://assets/gen/%s_r.jpg" % name)
	material.uv1_triplanar = true
	material.uv1_scale = Vector3.ONE * 0.5
	return material

func skin(node: String, name: String, tint := Color.WHITE):
	var material := textured(name)
	material.albedo_color = tint
	scene.get_node(node).mesh.material = material

func prop(id: String, at: Vector3, turn: float, solid := true):
	var folder := "res://assets/models/%s/" % id
	for file in DirAccess.get_files_at(folder):
		if file.ends_with(".gltf") or file.ends_with(".glb"):
			var node: Node3D = load(folder + file).instantiate()
			node.position = at
			node.rotation.y = turn
			add(node, scene, id)
			if solid:
				var body: StaticBody3D = add(StaticBody3D.new(), scene, id + " corpo")
				body.position = at + Vector3(0, 0.6, 0)
				var collision: CollisionShape3D = add(CollisionShape3D.new(), body, "Forma")
				collision.shape = BoxShape3D.new()
				collision.shape.size = Vector3(0.7, 1.2, 0.7)
			return

# Bacheca sulla parete davanti con le foto dei mostri.
func monsters():
	block("BachecaMostri", Vector3(3.8, 1.7, 0.08), Vector3(0, 1.7, 4.36), Color.WHITE, false)
	skin("BachecaMostri", "planks", Color("8a6a48"))
	text("MOSTRI", Vector3(0, 2.8, 4.3), PI, 90, Color("ff2b4e"))
	var files := [["thisMen", "thisman.png"], ["ciochins", "ciochins.jpg"], ["pacciani", "pacciani.jpg"], ["gnomo", "gnomo.jpg"]]
	for i in files.size():
		var x := 1.35 - i * 0.9
		var texture: Texture2D = load("res://assets/taccuino/" + files[i][1])
		var photo := Sprite3D.new()
		photo.texture = texture
		photo.pixel_size = 0.75 / maxf(texture.get_width(), texture.get_height())
		photo.position = Vector3(x, 1.8, 4.3)
		photo.rotation = Vector3(0, PI, (i % 2) * 0.08 - 0.04)
		add(photo, scene, "Foto " + files[i][0])
		text(files[i][0], Vector3(x, 1.2, 4.3), PI, 44, Color("f3ecec"))
	station("Mostri", Vector3(0, 0, 4.3))

func block(id: String, size: Vector3, at: Vector3, color: Color, solid := true):
	var mesh := MeshInstance3D.new()
	var shape := BoxMesh.new()
	shape.size = size
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	shape.material = material
	mesh.mesh = shape
	mesh.position = at
	add(mesh, scene, id)
	if solid:
		var body := add(StaticBody3D.new(), mesh, "Corpo")
		var collision: CollisionShape3D = add(CollisionShape3D.new(), body, "Forma")
		collision.shape = BoxShape3D.new()
		collision.shape.size = size

func text(value: String, at: Vector3, turn: float, size: int, color: Color):
	var label := Label3D.new()
	label.text = value
	label.font = load("res://assets/ui/vt323.ttf")
	label.font_size = size
	label.modulate = color
	label.position = at
	label.rotation.y = turn
	add(label, scene, "Scritta " + value)

func station(page: String, at: Vector3):
	var node := Node3D.new()
	node.position = at
	node.set_meta("page", page)
	add(node, scene, page)
	node.add_to_group("stazione", true)

func _initialize():
	scene.name = "Lobby"
	scene.position.y = 200
	scene.set_script(load("res://room.gd"))
	var wood := Color("3b2a20")
	var wall := Color("2a2226")
	block("Pavimento", Vector3(9, 0.2, 9), Vector3(0, -0.1, 0), wood)
	block("Soffitto", Vector3(9, 0.2, 9), Vector3(0, 4.1, 0), Color("141014"))
	block("Fondo", Vector3(9, 4, 0.2), Vector3(0, 2, -4.5), wall)
	block("Davanti", Vector3(9, 4, 0.2), Vector3(0, 2, 4.5), wall)
	block("Sinistra", Vector3(0.2, 4, 9), Vector3(-4.5, 2, 0), wall)
	block("Destra", Vector3(0.2, 4, 9), Vector3(4.5, 2, 0), wall)
	block("Tavolo", Vector3(2.2, 0.9, 1.0), Vector3(0, 0.45, -1), wood)
	block("Terminale", Vector3(0.7, 0.45, 0.1), Vector3(0, 1.15, -1.1), Color("0f3b30"), false)
	block("Tabellone", Vector3(0.08, 1.6, 2.6), Vector3(-4.36, 1.6, 0), Color("6b5030"), false)
	block("Mappa", Vector3(0.08, 1.6, 2.6), Vector3(4.36, 1.6, 0), Color("2f4a38"), false)
	skin("Pavimento", "planks")
	skin("Soffitto", "paint", Color("4a4248"))
	for name in ["Fondo", "Davanti", "Sinistra", "Destra"]:
		skin(name, "plaster", Color("8d8288"))
	skin("Tavolo", "planks", Color("9a7a58"))
	skin("Tabellone", "planks", Color("b08a5a"))
	skin("Mappa", "rust")
	# fogli appuntati sul tabellone delle impostazioni
	for i in 6:
		block("Foglio%d" % i, Vector3(0.01, 0.45, 0.35), Vector3(-4.31, 1.95 - (i / 3) * 0.6, -0.7 + (i % 3) * 0.7), Color("d8cfb8"), false)
	monsters()
	prop("wooden_bookshelf_worn", Vector3(-3.6, 0, -4.1), 0.0)
	prop("wooden_crate_02", Vector3(3.6, 0, -3.7), 0.4)
	prop("barrel_03", Vector3(3.8, 0, 3.6), 0.0)
	prop("old_military_crate", Vector3(-3.6, 0, 3.7), PI / 2)
	prop("painted_wooden_chair_01", Vector3(1.6, 0, -1.2), -0.8)
	prop("wooden_lantern_01", Vector3(0.8, 0.9, -0.9), 0.0, false)
	text("LIBERATE", Vector3(0, 2.9, -4.35), 0, 160, Color("ff2b4e"))
	text("IMPOSTAZIONI", Vector3(-4.3, 2.65, 0), PI / 2, 90, Color("f3ecec"))
	text("POSIZIONE", Vector3(4.3, 2.65, 0), -PI / 2, 90, Color("f3ecec"))
	text("PARTITA", Vector3(0, 1.6, -1.1), 0, 70, Color("27e0d6"))
	station("Panoramica", Vector3(0, 0, -1))
	station("Impostazioni", Vector3(-4.3, 0, 0))
	station("Posizione", Vector3(4.3, 0, 0))
	for item in [["LuceCentro", Vector3(0, 3.2, 0), "ffd2a0", 2.5], ["LuceRossa", Vector3(-3.5, 2, -3.5), "ff2b4e", 1.2], ["LuceCiano", Vector3(3.5, 2, -3.5), "27e0d6", 1.2]]:
		var light := OmniLight3D.new()
		light.position = item[1]
		light.light_color = Color(item[2])
		light.light_energy = item[3]
		light.omni_range = 9
		light.shadow_enabled = true
		add(light, scene, item[0])
	add(Node3D.new(), scene, "Persone")
	var player := CharacterBody3D.new()
	player.position = Vector3(0, 0.9, 2.8)
	add(player, scene, "Player")
	var collision: CollisionShape3D = add(CollisionShape3D.new(), player, "Forma")
	collision.shape = CapsuleShape3D.new()
	collision.shape.radius = 0.3
	collision.shape.height = 1.7
	var camera := Camera3D.new()
	camera.position.y = 0.7
	camera.environment = Environment.new()
	camera.environment.background_mode = Environment.BG_COLOR
	camera.environment.background_color = Color("08070a")
	camera.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	camera.environment.ambient_light_color = Color("3a2a30")
	add(camera, player, "Camera")
	var hud := add(CanvasLayer.new(), scene, "Hud")
	var tip: Label = add(Label.new(), hud, "Tip")
	tip.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	tip.offset_top = -60
	tip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tip.add_theme_font_size_override("font_size", 22)
	var packed := PackedScene.new()
	packed.pack(scene)
	ResourceSaver.save(packed, "res://lobby.tscn")
	quit()
