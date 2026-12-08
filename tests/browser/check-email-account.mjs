import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright-core";

const base = process.env.DAWAGHAR_URL;
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXE});
try {
  const page = await browser.newPage({viewport: {width: 360, height: 800}, serviceWorkers: "block"});
  const email = "care+" + randomUUID() + "@example.org";
  const password = randomUUID();
  await page.goto(base + "/account");
  const form = page.locator("main form");
  const id = form.getByLabel("Email address or account ID"), pass = form.getByLabel(/Password/);
  const alert = form.getByRole("alert");
  await form.getByRole("button", {name: "Register"}).click();
  await id.fill("incomplete@");
  await pass.fill(password);
  await form.getByRole("button", {name: "Create account"}).click();
  await alert.getByText(/complete email address/).waitFor();
  assert.equal(await id.getAttribute("aria-invalid"), "true");
  await id.fill("  " + email.toUpperCase() + "  ");
  await page.route("**/citizen-api/register", route => route.abort(), {times: 1});
  await form.getByRole("button", {name: "Create account"}).click();
  await alert.getByText(/check your connection/i).waitFor();
  assert.equal(await pass.inputValue(), password);
  await form.getByRole("button", {name: "Create account"}).click();
  await page.getByText(email, {exact: true}).waitFor();
  await page.reload();
  await page.getByText(email, {exact: true}).waitFor();
  await page.getByRole("button", {name: "Sign out"}).click();

  await form.getByRole("button", {name: "Register"}).click();
  await id.fill(email);
  await pass.fill(password);
  await form.getByRole("button", {name: "Create account"}).click();
  await alert.getByText(/use existing account/i).waitFor();
  await page.getByRole("button", {name: "हिन्दी"}).click();
  await alert.getByText(/मौजूदा खाता/).waitFor();
  await form.getByRole("button", {name: "मौजूदा खाता इस्तेमाल करें"}).click();
  assert.equal(await form.getByLabel("ईमेल पता या खाता आईडी").inputValue(), email);
  await form.getByRole("button", {name: "साइन इन"}).click();
  await page.getByText(email, {exact: true}).waitFor();
  console.log("Passed mobile email registration, connection retry, Hindi feedback and account sign-in.");
} finally {
  await browser.close();
}
