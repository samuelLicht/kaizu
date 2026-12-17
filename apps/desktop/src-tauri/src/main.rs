// Evita que se abra una consola junto a la ventana en Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    kaizu_desktop_lib::run()
}
