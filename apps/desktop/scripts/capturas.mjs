// Toma las capturas del README con la demo web. Uso: node capturas.mjs <url> <carpeta>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const [url = "http://127.0.0.1:4173", out = "capturas"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
const shot = async (name) => {
  await page.mouse.move(720, 10); // deja visible la barra superior
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log("captura", name);
};

await page.goto(url);
await page.getByRole("button", { name: /^Abrir Redes de computadores/ }).waitFor();
await shot("01-universo");

// Se hace clic en el planeta mismo: el centro del grupo puede caer sobre una estrella.
await page.getByRole("button", { name: /^Abrir Redes de computadores/ }).locator(".planet-body").click();
await shot("02-planeta");

await page.keyboard.press("Escape");
await page.getByRole("button", { name: /^TCP,/ }).click();
await shot("03-estrella");

await page.getByRole("navigation").getByRole("button", { name: /^Repasar/ }).click();
await page.getByRole("heading", { name: /para hoy/ }).waitFor();
await shot("04-repaso");

await page.getByRole("button", { name: "Empezar el repaso" }).click();
await page.keyboard.press("Space");
await shot("05-tarjeta");

await page.getByRole("button", { name: "Terminar" }).click();
await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
await page.getByRole("button", { name: /La célula y la energía/ }).first().click();
await page.getByRole("button", { name: /^\d+ estrellas$/ }).click();
await shot("06-lector");

await page.getByRole("navigation").getByRole("button", { name: "Universo" }).click();
await page.getByRole("button", { name: /^Abrir La célula y la energía/ }).locator(".planet-body").click();
await page.getByRole("button", { name: /^Guía de estudio/ }).click();
await shot("07-guia");

// Acercar con la rueda y arrastrar: solo para revisar, no va al README.
await page.getByRole("navigation").getByRole("button", { name: "Universo" }).click();
await page.keyboard.press("Escape");
const body = await page.getByRole("button", { name: /^Abrir Redes de computadores/ }).locator(".planet-body").boundingBox();
const at = { x: body.x + body.width / 2, y: body.y + body.height / 2 };
await page.mouse.move(at.x, at.y);
for (let i = 0; i < 6; i++) {
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(60);
}
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, "92-universo-acercado.png") });
await page.mouse.move(at.x, at.y);
await page.mouse.down();
await page.mouse.move(at.x - 200, at.y - 80, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, "93-universo-arrastrado.png") });
console.log("panel abierto tras arrastrar:", await page.locator(".planet-panel").count());

// Vista 3D: solo para revisar.
await page.getByRole("button", { name: "Ver el universo en 3D" }).click();
await page.locator(".universe-space canvas").waitFor();
await page.waitForTimeout(2500);
await page.screenshot({ path: join(out, "94-universo-3d.png") });
const box = await page.locator(".universe-space canvas").boundingBox();
const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
await page.mouse.move(mid.x, mid.y);
await page.mouse.down();
await page.mouse.move(mid.x + 260, mid.y - 120, { steps: 15 });
await page.mouse.up();
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, "95-universo-3d-girado.png") });
await page.getByRole("button", { name: "Ver el universo en 3D" }).click();

// En el teléfono solo para revisar que la demo se vea bien; no va al README.
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
await phone.goto(url);
await phone.getByRole("button", { name: /^Abrir Redes de computadores/ }).waitFor();
await phone.waitForTimeout(400);
await phone.screenshot({ path: join(out, "90-telefono-universo.png") });
await phone.getByRole("button", { name: /^Abrir Redes de computadores/ }).locator(".planet-body").click();
await phone.waitForTimeout(400);
await phone.screenshot({ path: join(out, "91-telefono-planeta.png") });
console.log("captura telefono");

await browser.close();
