extends "res://board.gd"

const LOGICAL := Vector2(900, 650)
const CARD := Vector2(230, 190)

var net: Node
var remote := {}
var textures := {}
var reports := VBoxContainer.new()
var signature := ""
var photo_signature := ""
var report_signature := ""
var loading := false

func _ready():
	super()
	area.size = Vector2(700, 460)
	var scroll := ScrollContainer.new()
	scroll.name = "Segnalazioni"
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	reports.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(reports)
	photos.get_parent().get_parent().add_child(scroll)

func space() -> Vector2:
	return (area.size - CARD).max(Vector2.ONE)

func to_logical(at: Vector2) -> Dictionary:
	var point := (at / space()).clamp(Vector2.ZERO, Vector2.ONE) * LOGICAL
	return {"x": point.x, "y": point.y}

func pin(data: Dictionary, at: Vector2) -> String:
	if not net.active:
		return super(data, at)
	var payload := to_logical(at)
	if data.has("report"):
		payload.id = data.report
		net.act("PIN_EVIDENCE", payload)
	elif data.has("photo"):
		payload.photo = data.photo
		net.act("PIN_PHOTO", payload)
	elif data.kind == "sign":
		payload.sign = data.sign
		net.act("ADD_SIGN", payload)
	else:
		net.act("ADD_EVIDENCE", {"title": data.title})
	return ""

func unpin(id: String):
	if net.active and remote.has(id):
		net.act("UNPIN_EVIDENCE", {"id": remote[id]})
	else:
		super(id)

func link(a: String, b: String):
	if not net.active:
		super(a, b)
		return
	var one_sign: bool = (cards[a].kind == "sign") != (cards[b].kind == "sign")
	net.act("LINK_EVIDENCE", {"a": remote[a], "b": remote[b], "relation": "yes" if one_sign else "rel"})

func click_wire(event: InputEvent):
	if not net.active:
		super(event)
		return
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	for l in links:
		var points := curve(pin_point(l.a, true), pin_point(l.b, false))
		for i in points.size() - 1:
			if Geometry2D.get_closest_point_to_segment(event.position, points[i], points[i + 1]).distance_to(event.position) < 9:
				if l.rel == "yes":
					net.act("LINK_EVIDENCE", {"a": remote[l.a], "b": remote[l.b], "relation": "no"})
				else:
					net.act("UNLINK_EVIDENCE", {"id": l.server})
				return

func move_card(event: InputEvent, card: Control):
	super(event, card)
	if not net.active or not event is InputEventMouseButton:
		return
	if event.button_index != MOUSE_BUTTON_LEFT or event.pressed:
		return
	for id in cards:
		if cards[id].node == card and remote.has(id):
			var payload := to_logical(card.position)
			payload.id = remote[id]
			net.act("MOVE_EVIDENCE", payload)

func apply(state: Dictionary):
	if loading or (visible and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)):
		return
	loading = true
	await load_textures(state)
	apply_photos(state.photos)
	apply_reports(state.evidence)
	apply_cards(state)
	loading = false

func load_textures(state: Dictionary):
	for entry in state.photos:
		if not textures.has(entry.id):
			var texture: Texture2D = await net.photo(entry.id)
			if texture:
				textures[entry.id] = texture

func photo_title(id: String) -> String:
	return "Foto " + id.left(4)

func clear(box: Node):
	for child in box.get_children():
		child.queue_free()

func apply_photos(list: Array):
	var value := JSON.stringify([list, textures.keys()])
	if value == photo_signature:
		return
	photo_signature = value
	clear(photos)
	for entry in list:
		source(photos, photo_title(entry.id), {"kind": "photo", "title": photo_title(entry.id), "image": textures.get(entry.id), "photo": entry.id})

func apply_reports(evidence: Array):
	var open_reports := evidence.filter(func(e): return int(e.pinned) == 0)
	var value := JSON.stringify(open_reports)
	if value == report_signature:
		return
	report_signature = value
	clear(reports)
	for e in open_reports:
		source(reports, e.title, {"kind": "note", "title": e.title, "report": e.id})

func apply_cards(state: Dictionary):
	var pinned: Array = state.evidence.filter(func(e): return int(e.pinned) == 1)
	var server_links: Array = state.get("links", [])
	var value := JSON.stringify([pinned, server_links, textures.keys()])
	if value == signature:
		return
	signature = value
	for id in cards.keys():
		super.unpin(id)
	remote.clear()
	var local := {}
	for e in pinned:
		var data := {"kind": "note", "title": e.title}
		if e.kind == "sign":
			data = {"kind": "sign", "sign": e.sign, "title": SIGNS.get(e.sign, e.title)}
		elif e.kind == "photo":
			data = {"kind": "photo", "title": photo_title(e.photo_id)}
			if textures.has(e.photo_id):
				data.image = textures[e.photo_id]
		var id: String = super.pin(data, Vector2(e.x, e.y) / LOGICAL * space())
		remote[id] = e.id
		local[e.id] = id
	for l in server_links:
		if local.has(l.a) and local.has(l.b):
			links.append({"a": local[l.a], "b": local[l.b], "rel": l.relation, "server": l.id})
	refresh()
	if not visible:
		update_wall.call_deferred()
