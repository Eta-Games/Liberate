extends CanvasLayer

signal pressed

var button := Button.new()

func _ready():
	layer = 3
	button.text = "[R] Nuova partita"
	button.focus_mode = Control.FOCUS_NONE
	button.add_theme_font_size_override("font_size", 28)
	button.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	button.grow_horizontal = Control.GROW_DIRECTION_BOTH
	button.offset_top = 90
	button.offset_bottom = 150
	button.pressed.connect(press)
	add_child(button)
	hide()

func press():
	if visible and not button.disabled:
		button.disabled = true
		pressed.emit()

func set_shown(value: bool):
	visible = value
	button.disabled = false
