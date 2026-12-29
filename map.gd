extends Control
# Mappa stradale (OpenStreetMap): trascina, rotella, clic per spostare la base.
signal picked(lat: float, lon: float)
const URL := "https://tile.openstreetmap.org/%d/%d/%d.png"
const CACHE := "user://tiles"
const R := 6371000.0
var zoom := 18
var center := Vector2(43.1107, 12.3908) # lat, lon
var game := {}
var players: Array = []
var online: Array = []
var placing := false
var tiles := {}
var dragged := 0.0

func _ready():
	clip_contents = true
	custom_minimum_size = Vector2(500, 420)

# coordinate in pixel del mondo (Web Mercator)
func world(lat: float, lon: float) -> Vector2:
	var s := 256.0 * pow(2, zoom)
	var rad := deg_to_rad(lat)
	return Vector2((lon + 180.0) / 360.0 * s, (1.0 - log(tan(rad) + 1.0 / cos(rad)) / PI) / 2.0 * s)

func latlon(point: Vector2) -> Vector2:
	var s := 256.0 * pow(2, zoom)
	var n := PI * (1.0 - 2.0 * point.y / s)
	return Vector2(rad_to_deg(atan(sinh(n))), point.x / s * 360.0 - 180.0)

func screen(lat: float, lon: float) -> Vector2:
	return world(lat, lon) - world(center.x, center.y) + size / 2

func update_state(value: Dictionary, list: Array, connected: Array = []):
	var first: bool = game.get("origin_lat") == null and value.get("origin_lat") != null
	game = value
	players = list
	online = connected
	if first:
		recenter()
	queue_redraw()

func recenter():
	if game.get("origin_lat") != null:
		center = Vector2(game.origin_lat, game.origin_lon)
		queue_redraw()

func load_tile(key: Vector3i):
	tiles[key] = null
	var path := "%s/%d_%d_%d.png" % [CACHE, key.z, key.x, key.y]
	var image := Image.new()
	if FileAccess.file_exists(path) and image.load_png_from_buffer(FileAccess.get_file_as_bytes(path)) == OK:
		tiles[key] = ImageTexture.create_from_image(image)
		queue_redraw.call_deferred()
		return
	var request := HTTPRequest.new()
	request.timeout = 10.0
	add_child(request)
	# OpenStreetMap chiede uno User-Agent riconoscibile e la cache locale
	request.request(URL % [key.z, key.x, key.y], ["User-Agent: Liberate/0.1 (+https://github.com/Eta-Games/Liberate)"])
	var result: Array = await request.request_completed
	request.queue_free()
	if result[1] == 200 and image.load_png_from_buffer(result[3]) == OK:
		tiles[key] = ImageTexture.create_from_image(image)
		DirAccess.make_dir_recursive_absolute(CACHE)
		FileAccess.open(path, FileAccess.WRITE).store_buffer(result[3])
		queue_redraw()
	else:
		await get_tree().create_timer(5).timeout
		tiles.erase(key)

func _draw():
	draw_rect(Rect2(Vector2.ZERO, size), Color("15110f"))
	var origin := world(center.x, center.y) - size / 2
	var from := Vector2i((origin / 256).floor())
	var to := Vector2i(((origin + size) / 256).floor())
	for x in range(from.x, to.x + 1):
		for y in range(from.y, to.y + 1):
			var key := Vector3i(x, y, zoom)
			if not tiles.has(key):
				load_tile(key)
			elif tiles[key]:
				draw_texture(tiles[key], Vector2(x, y) * 256 - origin)
	var font := get_theme_default_font()
	if game.get("origin_lat") != null:
		var base := screen(game.origin_lat, game.origin_lon)
		var meters := 156543.034 * cos(deg_to_rad(game.origin_lat)) / pow(2, zoom)
		draw_arc(base, float(game.get("radius_m", 100)) / meters, 0, TAU, 96, Color("ffd23f"), 3)
		draw_circle(base, 8, Color("ff2b4e"))
		draw_string(font, base + Vector2(10, 4), "BASE")
		for p in players:
			if p.get("x") == null:
				continue
			var lat: float = game.origin_lat + rad_to_deg((p.y - game.base_y) / R)
			var lon: float = game.origin_lon + rad_to_deg((p.x - game.base_x) / (R * cos(deg_to_rad(game.origin_lat))))
			var at := screen(lat, lon)
			# secondi dall'ultimo GPS (server e gioco stanno sullo stesso PC)
			var age := int(Time.get_unix_time_from_system() - float(p.get("gps_at", 0) if p.get("gps_at") != null else 0) / 1000.0)
			var color := Color("27e0d6")
			var text := str(p.name)
			if int(p.get("alive", 1)) == 0:
				color = Color("6b6b6b")
				text += " (eliminato)"
			elif not p.id in online:
				color = Color("ff5468")
				text += " (offline)"
			elif age > 20:
				color = Color("ffa03f")
				text += " (%d s fa)" % age
			marker(at, color, text)
	draw_string(font, Vector2(6, size.y - 6), "© OpenStreetMap contributors", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color.BLACK)

func marker(at: Vector2, color: Color, text: String):
	var font := get_theme_default_font()
	draw_circle(at, 9, Color.BLACK)
	draw_circle(at, 7, color)
	draw_string_outline(font, at + Vector2(11, 5), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 6, Color.BLACK)
	draw_string(font, at + Vector2(11, 5), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, color)

func set_zoom(value: int):
	zoom = clampi(value, 3, 19)
	queue_redraw()

func _gui_input(event):
	if event is InputEventMouseButton:
		if event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_UP:
			set_zoom(zoom + 1)
		elif event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			set_zoom(zoom - 1)
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				dragged = 0.0
			elif placing and dragged < 6:
				var at := latlon(world(center.x, center.y) + event.position - size / 2)
				placing = false
				picked.emit(at.x, at.y)
		accept_event()
	elif event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT:
		dragged += event.relative.length()
		center = latlon(world(center.x, center.y) - event.relative)
		queue_redraw()
