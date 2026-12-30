extends CanvasLayer
# Tabellone prove, portato da public/board.js del ramo main.

# indizi e tratti delle entità: si bilancia tutto da qui
const SIGNS := {
	"nebbia": "Nebbia bianca in foto", "sagoma": "Sagoma e occhi in foto", "salto": "Sparisce e riappare altrove",
	"voce": "Voce «go to sleep»", "rumore": "Disturbo audio", "gps": "Interferenze GPS",
	"passi": "Passi brevi e continui", "veloce": "Si muove in fretta", "lontano": "Ti punta da lontano",
	"marcata": "Foto molto marcata", "corsa": "Figura che corre in foto", "scia": "Scie di movimento in foto",
	"fumo": "Fumo nero e bluastro in foto", "tenace": "Non smette di inseguire",
	"bassi": "Figura bassa nascosta in foto", "spada": "Fendente di spada",
}
const ENTITIES := {
	"This Man": ["nebbia", "salto", "lontano", "voce"],
	"Ciochins": ["corsa", "scia", "veloce", "spada"],
	"Pacciani": ["fumo", "tenace", "lontano", "passi"],
	"Lo gnomo": ["bassi", "passi", "veloce"],
}
const COLORS := {"yes": Color("78e3b2"), "no": Color("ff5468"), "rel": Color("eee9e7")}
const LABELS := {"yes": "C'È", "no": "NON C'È", "rel": "collegato"}

var cards := {}       # id -> {node, kind, sign}
var links: Array = [] # {a, b, rel}
var area := Panel.new()
var wires := Control.new()
var photos := VBoxContainer.new()
var suspects := Label.new()
var note := LineEdit.new()
var wiring := ""
const MENU_WIDTH := 340.0
const SURFACE := Vector2(1.76, 1.16)   # sughero visibile, in metri
var menu := PanelContainer.new()
var next_id := 0
var mirror := Node3D.new()   # quello che si vede appeso sulla bacheca vera
var cork := cork_texture()

func _ready():
	layer = 2
	# niente schermo pieno: l'area sta esattamente sopra la bacheca vera, il menu a destra
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = preload("res://ui_theme.gd").make(Color("d39a5b"))
	add_child(root)
	area.add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	area.clip_contents = true
	area.set_drag_forwarding(Callable(), can_drop, drop.bind(area))
	area.gui_input.connect(click_wire)
	root.add_child(area)
	wires.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	wires.mouse_filter = Control.MOUSE_FILTER_IGNORE
	wires.z_index = 1
	wires.draw.connect(draw_wires)
	area.add_child(wires)

	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.07, 0.05, 0.045, 0.93)
	style.border_color = Color("8a603c")
	style.border_width_left = 3
	style.set_content_margin_all(14)
	menu.add_theme_stylebox_override("panel", style)
	root.add_child(menu)
	var side := VBoxContainer.new()
	menu.add_child(side)
	text(side, "[E] o [Esc] chiudi    [TAB] taccuino").autowrap_mode = TextServer.AUTOWRAP_OFF
	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	side.add_child(tabs)
	var signs := VBoxContainer.new()
	for tab in [["Indizi", signs], ["Foto", photos]]:
		var scroll := ScrollContainer.new()
		scroll.name = tab[0]
		scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		tab[1].size_flags_horizontal = Control.SIZE_EXPAND_FILL
		scroll.add_child(tab[1])
		tabs.add_child(scroll)
	for id in SIGNS:
		source(signs, SIGNS[id], {"kind": "sign", "sign": id, "title": SIGNS[id]})
	note.placeholder_text = "Scrivi una nota e premi Invio"
	note.max_length = 80
	note.text_submitted.connect(func(t: String):
		if not t.strip_edges().is_empty():
			pin({"kind": "note", "title": t.strip_edges()}, random_spot())
			note.clear())
	side.add_child(note)
	text(side, "COSA POTREBBE ESSERE").autowrap_mode = TextServer.AUTOWRAP_OFF
	side.add_child(suspects)
	update_suspects()
	hide()

func text(parent: Node, value: String) -> Label:
	var label := Label.new()
	label.text = value
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label

# voce laterale: si trascina sul tabellone, oppure un clic la fissa
func source(parent: Node, title: String, data: Dictionary):
	var button := Button.new()
	button.text = title
	button.icon = data.get("image")
	button.pressed.connect(func(): pin(data, random_spot()))
	button.set_drag_forwarding(func(_at):
		var preview := Label.new()
		preview.text = title
		button.set_drag_preview(preview)
		return data, Callable(), Callable())
	parent.add_child(button)

func add_photo(image: Texture2D, title: String):
	source(photos, title, {"kind": "photo", "title": title, "image": image})

func random_spot() -> Vector2:
	return Vector2(randf_range(20, maxf(area.size.x - 240, 21)), randf_range(20, maxf(area.size.y - 180, 21)))

func can_drop(_at: Vector2, data) -> bool:
	return data is Dictionary and data.has("kind")

func drop(at: Vector2, data, on: Control):
	pin(data, at if on == area else on.position + at)

func pin(data: Dictionary, at: Vector2) -> String:
	# lo stesso indizio o la stessa foto stanno sul tabellone una volta sola
	for id in cards:
		if data.kind != "note" and cards[id].kind == data.kind and cards[id].title == data.title:
			return id
	next_id += 1
	var id := str(next_id)
	var card := PanelContainer.new()
	var paper := StyleBoxFlat.new()
	paper.bg_color = Color("22303a") if data.kind == "sign" else Color("d3b890")
	paper.border_color = Color("a82c35")
	paper.border_width_top = 7
	paper.set_content_margin_all(10)
	card.add_theme_stylebox_override("panel", paper)
	var row := HBoxContainer.new()
	card.add_child(row)
	var body := VBoxContainer.new()
	body.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(body)
	var title := text(body, data.title)
	title.custom_minimum_size.x = 170
	title.add_theme_color_override("font_color", Color.WHITE if data.kind == "sign" else Color("32251e"))
	if data.has("image"):
		var picture := TextureRect.new()
		picture.texture = data.image
		picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		picture.custom_minimum_size = Vector2(170, 96)
		picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
		body.add_child(picture)
	var tools := VBoxContainer.new()
	row.add_child(tools)
	var close := Button.new()
	close.text = "×"
	close.pressed.connect(unpin.bind(id))
	tools.add_child(close)
	var port := Button.new()
	port.text = "●"
	port.tooltip_text = "Trascina per collegare"
	port.gui_input.connect(drag_wire.bind(id))
	tools.add_child(port)
	card.gui_input.connect(move_card.bind(card))
	card.set_drag_forwarding(Callable(), can_drop, drop.bind(card))
	area.add_child(card)
	card.position = at.clamp(Vector2.ZERO, (area.size - Vector2(230, 90)).max(Vector2.ZERO))
	cards[id] = {"node": card, "kind": data.kind, "sign": data.get("sign", ""), "title": data.title}
	wires.queue_redraw()
	return id

func unpin(id: String):
	cards[id].node.queue_free()
	cards.erase(id)
	links = links.filter(func(l): return l.a != id and l.b != id)
	refresh()

func move_card(event: InputEvent, card: Control):
	if event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT:
		card.position = (card.position + event.relative).clamp(Vector2.ZERO, (area.size - card.size).max(Vector2.ZERO))
		wires.queue_redraw()

func drag_wire(event: InputEvent, id: String):
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			wiring = id
		elif wiring == id:
			wiring = ""
			var mouse := area.get_local_mouse_position()
			for other in cards:
				if other != id and cards[other].node.get_rect().has_point(mouse):
					link(id, other)
					break
	wires.queue_redraw()

func link(a: String, b: String):
	links = links.filter(func(l): return not ((l.a == a and l.b == b) or (l.a == b and l.b == a)))
	var one_sign: bool = (cards[a].kind == "sign") != (cards[b].kind == "sign")
	links.append({"a": a, "b": b, "rel": "yes" if one_sign else "rel"})
	refresh()

func pin_point(id: String, out: bool) -> Vector2:
	var card: Control = cards[id].node
	return card.position + Vector2(card.size.x if out else 0.0, card.size.y / 2)

# curva alla Unreal tra l'uscita di una scheda e l'ingresso dell'altra
func curve(a: Vector2, b: Vector2) -> PackedVector2Array:
	var bend := Vector2(maxf(40, absf(b.x - a.x) / 2), 0)
	var points := PackedVector2Array()
	for i in 25:
		points.append(a.bezier_interpolate(a + bend, b - bend, b, i / 24.0))
	return points

func draw_wires():
	for l in links:
		var points := curve(pin_point(l.a, true), pin_point(l.b, false))
		wires.draw_polyline(points, COLORS[l.rel], 3, true)
		wires.draw_string(ThemeDB.fallback_font, points[12] + Vector2(-20, -8), LABELS[l.rel], HORIZONTAL_ALIGNMENT_LEFT, -1, 14, COLORS[l.rel])
	if wiring != "":
		wires.draw_polyline(curve(pin_point(wiring, true), area.get_local_mouse_position()), Color.WHITE, 2, true)

# un clic sul filo: C'È -> NON C'È -> tolto
func click_wire(event: InputEvent):
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	for l in links:
		var points := curve(pin_point(l.a, true), pin_point(l.b, false))
		for i in points.size() - 1:
			if Geometry2D.get_closest_point_to_segment(event.position, points[i], points[i + 1]).distance_to(event.position) < 9:
				if l.rel == "yes":
					l.rel = "no"
				else:
					links.erase(l)
				refresh()
				return

func refresh():
	wires.queue_redraw()
	update_suspects()

func update_suspects():
	var marks := {}
	for l in links:
		if l.rel == "rel":
			continue
		for id in [l.a, l.b]:
			if cards[id].kind == "sign":
				var s: String = cards[id].sign
				if not marks.has(s):
					marks[s] = {}
				marks[s][l.rel] = true
	var lines: Array[String] = []
	var yes: Array = []
	var no: Array = []
	for s in marks:
		if marks[s].size() > 1:
			lines.append("Contraddizione: " + SIGNS[s])
		elif marks[s].has("yes"):
			yes.append(s)
		else:
			no.append(s)
	for entity in ENTITIES:
		var traits: Array = ENTITIES[entity]
		var possible: bool = yes.all(func(s): return s in traits) and not no.any(func(s): return s in traits)
		var matched := yes.filter(func(s): return s in traits).size()
		lines.append(("• " if possible else "✗ ") + entity + ("" if matched == 0 else "  (%d indizi)" % matched))
	suspects.text = "\n".join(lines)

func cork_texture() -> ImageTexture:
	var noise := FastNoiseLite.new()
	noise.frequency = 0.12
	var image := Image.create_empty(256, 256, false, Image.FORMAT_RGBA8)
	for y in 256:
		for x in 256:
			var n := noise.get_noise_2d(x, y)
			image.set_pixel(x, y, Color("8a603c").lightened(maxf(n, 0) * 0.45).darkened(maxf(-n, 0) * 0.55))
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)

func slab(parent: Node3D, size: Vector3, at: Vector3, color: Color, texture: Texture2D = null) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.albedo_texture = texture
	material.roughness = 0.95
	if texture:
		material.uv1_triplanar = true
		material.uv1_scale = Vector3.ONE * 1.6
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.position = at
	parent.add_child(node)
	return node

func paper(parent: Node3D, at: Vector2, size: Vector2, color: Color, title := "", tilt := 0.0, picture: Texture2D = null):
	var sheet := slab(parent, Vector3(size.x, size.y, 0.006), Vector3(at.x, at.y, 0.03), color)
	sheet.rotation.z = tilt
	slab(sheet, Vector3(0.028, 0.028, 0.02), Vector3(0, size.y / 2 - 0.025, 0.012), Color("b3202c"))
	if picture:
		var photo := Sprite3D.new()
		photo.texture = picture
		photo.pixel_size = (size.x - 0.03) / picture.get_width()
		photo.position = Vector3(0, -0.015, 0.006)
		photo.shaded = true
		sheet.add_child(photo)
	elif title != "":
		var label := Label3D.new()
		label.text = title
		label.font_size = 28
		label.pixel_size = 0.001
		label.width = size.x * 920
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.outline_size = 0
		label.modulate = Color("241a14")
		label.shaded = true
		label.position.z = 0.006
		sheet.add_child(label)

func thread(parent: Node3D, a: Vector2, b: Vector2, color: Color):
	var line := slab(parent, Vector3(a.distance_to(b), 0.008, 0.004), Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, 0.045), color)
	line.rotation.z = (b - a).angle()

# bacheca appesa: sughero, cornice, carte di contorno e le schede fissate
func build_wall() -> Node3D:
	var wall := Node3D.new()
	slab(wall, Vector3(1.8, 1.2, 0.04), Vector3.ZERO, Color.WHITE, cork)
	for y in [-0.62, 0.62]:
		slab(wall, Vector3(1.9, 0.07, 0.07), Vector3(0, y, 0.01), Color("3b2415"))
	for x in [-0.92, 0.92]:
		slab(wall, Vector3(0.07, 1.3, 0.07), Vector3(x, 0, 0.01), Color("3b2415"))
	paper(wall, Vector2(0, 0.46), Vector2(0.5, 0.14), Color("e8dcc0"), "INDAGINE")
	paper(wall, Vector2(-0.64, 0.38), Vector2(0.3, 0.26), Color("d9c58f"), "", 0.09)
	paper(wall, Vector2(0.62, 0.4), Vector2(0.34, 0.24), Color("cfc8ba"), "", -0.07)
	thread(wall, Vector2(-0.64, 0.48), Vector2(0, 0.5), Color("a3242c"))
	thread(wall, Vector2(0, 0.5), Vector2(0.62, 0.49), Color("a3242c"))
	wall.add_child(mirror)
	return wall

# il tabellone si sovrappone al rettangolo che la bacheca occupa sullo schermo
func open(rect: Rect2):
	if area.size.x > 0 and area.size.y > 0:
		for id in cards:
			cards[id].node.position *= rect.size / area.size
	area.position = rect.position
	area.size = rect.size
	mirror.hide()
	show()
	wires.queue_redraw()
	# ancorato in altezza, entra scorrendo da destra
	menu.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	menu.offset_left = 0
	menu.offset_right = MENU_WIDTH
	var slide := create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC)
	slide.tween_property(menu, "offset_left", -MENU_WIDTH, 0.25)
	slide.tween_property(menu, "offset_right", 0.0, 0.25)

func close():
	wiring = ""
	hide()
	update_wall()
	mirror.show()

# punto del tabellone 2D -> punto sulla bacheca vera
func on_wall(at: Vector2) -> Vector2:
	return (at / area.size.max(Vector2.ONE) - Vector2(0.5, 0.5)) * Vector2(SURFACE.x, -SURFACE.y)

# ricopia sulla bacheca vera le schede e i fili, nello stesso punto e della stessa misura
func update_wall():
	for child in mirror.get_children():
		child.queue_free()
	for id in cards:
		var card: Control = cards[id].node
		var picture: Texture2D = null
		for child in card.find_children("*", "TextureRect", true, false):
			picture = child.texture
		var color := Color("9fb8c6") if cards[id].kind == "sign" else Color("e3d2ac")
		var size := card.size / area.size.max(Vector2.ONE) * SURFACE
		paper(mirror, on_wall(card.position + card.size / 2), size, color, cards[id].title, 0.0, picture)
	for l in links:
		thread(mirror, on_wall(pin_point(l.a, true)), on_wall(pin_point(l.b, false)), COLORS[l.rel])
