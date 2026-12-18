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

const redes = page.getByRole("button", { name: /^Abrir Redes de computadores/ });
for (let i = 0; i < 3; i++) {
  console.log("caja", JSON.stringify(await redes.boundingBox()));
  await page.waitForTimeout(150);
}
await page.screenshot({ path: join(out, "00-antes-de-abrir.png") });
await redes.locator(".planet-body").click({ timeout: 8000 }).catch(async (e) => {
  console.log("clic normal falló:", e.message.split("\n")[0]);
  await redes.click({ force: true });
});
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
