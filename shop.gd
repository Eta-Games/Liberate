extends "res://station.gd"
# Negozio: si compra il PATCH-LINK, gli altri articoli arriveranno.

# id, nome, costo (come in server/src/powerups.js), descrizione, in vendita
const ITEMS := [
	["PATCH-LINK", "PATCH-LINK", 3, "Un centralino per far parlare due giocatori.", true],
	["BROADCAST", "Messaggio a tutti", 2, "In arrivo.", false],
	["PHOTO", "Richiedi una foto", 3, "In arrivo.", false],
]

var credits: Label
var notice: Label
var buttons := {}
var owned: Label
var wallet := 0

func _init():
	heading = "NEGOZIO"
	accent = Color("e0b04a")

func build():
	credits = text(card(), "Crediti: -")
	credits.add_theme_font_size_override("font_size", 30)
	for item in ITEMS:
		var inside := card(item[1])
		text(inside, item[3]).add_theme_color_override("font_color", UI.DIM)
		if item[4]:
			owned = text(inside, "")
		var b := button(inside, "Compra  -  %d crediti" % item[2], func(): net.act("BUY", {"item": item[0]}))
		b.disabled = true
		buttons[item[0]] = b
	notice = text(box, "")

func update(state: Dictionary):
	wallet = int(state.game.get("wallet", 0)) if state.game.get("wallet") != null else 0
	credits.text = "Crediti: %d" % wallet
	# compra solo il Centralinista, a round avviato
	var can: bool = net.patch != null and state.game.get("phase", "") != "LOBBY"
	for item in ITEMS:
		buttons[item[0]].disabled = not (item[4] and can and wallet >= item[2])
	var links := int(net.patch.links) if net.patch != null else 0
	owned.text = "Ne hai %d: il centralino è sulla parete sinistra." % links if links > 0 else ""

func show_note(value: String):
	notice.text = value

func open():
	notice.text = ""
	super()
