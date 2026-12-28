extends Control

var state := {}

func _ready():
	custom_minimum_size = Vector2(400, 400)

func _draw():
	var center := size / 2
	var game: Dictionary = state.get("game", {})
	var radius = game.get("radius_m")
	var scale_m: float = 190.0 / (radius if radius else 100.0)
	var base := Vector2(num(game.get("base_x")), num(game.get("base_y")))
	draw_circle(center, 190, Color(0, 0.15, 0.05))
	draw_arc(center, 190, 0, TAU, 64, Color.GREEN)
	draw_arc(center, 95, 0, TAU, 64, Color(0, 0.5, 0))
	draw_circle(center, 6, Color.WHITE)
	for player in state.get("players", []):
		if player.get("x") == null:
			continue
		var offset := (Vector2(player.x, player.y) - base) * scale_m
		var point := center + Vector2(offset.x, -offset.y).limit_length(190)
		draw_circle(point, 5, Color.GREEN if player.alive else Color.RED)
		draw_string(ThemeDB.fallback_font, point + Vector2(8, 4), player.name, HORIZONTAL_ALIGNMENT_LEFT, -1, 14)

func num(value) -> float:
	return value if value != null else 0.0
