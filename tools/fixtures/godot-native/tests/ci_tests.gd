extends SceneTree

func _initialize() -> void:
    if not ResourceLoader.exists("res://Scenes/Main.tscn"):
        push_error("Expected main scene is missing.")
        quit(1)
        return

    var scene: PackedScene = load("res://Scenes/Main.tscn")
    if scene == null:
        push_error("Main scene could not be loaded.")
        quit(1)
        return

    print("IGS_GODOT_TESTS_PASSED")
    quit(0)
