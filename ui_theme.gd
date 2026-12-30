extends RefCounted
# Stile comune dei menu della baracca.

const INK := Color("eee9e7")
const DIM := Color("9a928c")

static func flat(bg: Color, border: Color, width := 1, margin := 10) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(width)
	s.set_corner_radius_all(6)
	s.set_content_margin_all(margin)
	return s

static func make(accent: Color) -> Theme:
	var t := Theme.new()
	t.default_font = load("res://assets/ui/vt323.ttf")
	t.default_font_size = 20
	t.set_color("font_color", "Label", INK)
	for kind in ["Button", "OptionButton"]:
		t.set_stylebox("normal", kind, flat(Color(accent, 0.12), Color(accent, 0.55), 1, 8))
		t.set_stylebox("hover", kind, flat(Color(accent, 0.28), accent, 1, 8))
		t.set_stylebox("pressed", kind, flat(Color(accent, 0.45), accent, 2, 8))
		t.set_stylebox("disabled", kind, flat(Color(1, 1, 1, 0.03), Color(1, 1, 1, 0.12), 1, 8))
		t.set_color("font_color", kind, INK)
		t.set_color("font_disabled_color", kind, DIM)
	t.set_stylebox("normal", "LineEdit", flat(Color(0, 0, 0, 0.4), Color(accent, 0.55), 1, 8))
	t.set_stylebox("panel", "PanelContainer", flat(Color(1, 1, 1, 0.04), Color(accent, 0.25)))
	t.set_constant("separation", "VBoxContainer", 8)
	t.set_constant("separation", "HBoxContainer", 8)
	return t
