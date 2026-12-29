extends "res://map.gd"
# Mappa della torre: giocatori, prop e mostro come spilli.

func update_state(value: Dictionary, list: Array, connected: Array = []):
	super(value, list, connected)
	queue_redraw()

# inquadra tutta l'area di gioco
func fit():
	if game.get("origin_lat") == null:
		return
	var span := float(game.get("radius_m", 100)) * 2.4
	var meters := 156543.034 * cos(deg_to_rad(game.origin_lat))
	set_zoom(int(floor(log(meters * minf(size.x, size.y) / span) / log(2.0))))
	recenter()

func marker(at: Vector2, color: Color, text: String):
	var head := at - Vector2(0, 22)
	draw_line(at, head, Color.BLACK, 5)
	draw_line(at, head, Color("dddddd"), 2)
	draw_circle(head, 10, Color.BLACK)
	draw_circle(head, 8, color)
	draw_circle(head - Vector2(3, 3), 2.5, Color(1, 1, 1, 0.8))
	var font := get_theme_default_font()
	draw_string_outline(font, head + Vector2(13, 5), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 6, Color.BLACK)
	draw_string(font, head + Vector2(13, 5), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, color)

# metri del server -> punto sullo schermo
func at_metres(x: float, y: float) -> Vector2:
	var lat: float = game.origin_lat + rad_to_deg((y - game.base_y) / R)
	var lon: float = game.origin_lon + rad_to_deg((x - game.base_x) / (R * cos(deg_to_rad(game.origin_lat))))
	return screen(lat, lon)

var props: Array = []
var monsters: Array = []

func _draw():
	super()
	if game.get("origin_lat") == null:
		draw_string(get_theme_default_font(), Vector2(20, 30), "Nessun segnale: serve una partita online", HORIZONTAL_ALIGNMENT_LEFT, -1, 18, Color.WHITE)
		return
	for p in props:
		if p.get("collected_by") == null:
			marker(at_metres(p.x, p.y), Color("ffd23f"), str(p.id))
	for m in monsters:
		marker(at_metres(m.x, m.y), Color("b026ff"), "MOSTRO")
