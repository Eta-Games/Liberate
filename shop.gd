extends "res://station.gd"
# Negozio: per ora solo la vetrina, gli acquisti non sono ancora collegati.

# nome, costo (come in server/src/powerups.js)
const ITEMS := [["Messaggio a tutti", 2], ["Richiedi una foto", 3], ["PATCH-LINK", 3]]

var credits: Label

func build():
	text(box, "NEGOZIO")
	credits = text(box, "Crediti: -")
	for item in ITEMS:
		button(box, "%s  (%d crediti)" % item).disabled = true
	text(box, "Acquisti in arrivo.")

func update(state: Dictionary):
	credits.text = "Crediti: %d" % int(state.game.wallet) if state.game.get("wallet") != null else "Crediti: -"
