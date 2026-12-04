import * as fs from "node:fs"
import * as path from "node:path"
import { expect, test } from "@mobrowser/cli/e2e"

// The form never sends here: Send stays disabled, so nothing reaches the feedback service.

test("the feedback form blocks files over 20 MB and more than 10 files", async ({ page, app }) => {
  const dir = test.info().outputPath("attachments")
  fs.mkdirSync(dir, { recursive: true })
  const big = path.join(dir, "recording.mov")
  fs.writeFileSync(big, Buffer.alloc(20 * 1024 * 1024 + 1))
  const logs = Array.from({ length: 11 }, (_, i) => {
    const file = path.join(dir, `log-${i + 1}.txt`)
    fs.writeFileSync(file, `line ${i + 1}\n`)
    return file
  })

  await page.getByRole("button", { name: "More options" }).click()
  await page.getByRole("menuitem", { name: "Send Feedback…" }).click()
  const dialog = page.getByRole("dialog", { name: "Send Feedback" })
  await expect(dialog).toBeVisible()
  const send = dialog.getByRole("button", { name: "Send" })
  await expect(send).toBeDisabled()
  await dialog.getByLabel("Message").fill("The sidebar flickers when I resize the window.")
  await expect(send).toBeEnabled()

  // One file just over the limit: named in the error, and Send is blocked until it's removed.
  await app.answerDialog({ paths: [big, logs[0]] })
  await dialog.getByRole("button", { name: "Attach Files…" }).click()
  await expect(dialog.getByText("“recording.mov” is larger than 20 MB. Remove it to send.")).toBeVisible()
  await expect(send).toBeDisabled()
  await dialog.getByRole("button", { name: "Remove recording.mov" }).click()
  await expect(send).toBeEnabled()

  // Eleven files: one too many.
  await app.answerDialog({ paths: logs.slice(1) })
  await dialog.getByRole("button", { name: "Attach Files…" }).click()
  await expect(dialog.getByRole("list", { name: "Attached files" }).getByRole("listitem")).toHaveCount(11)
  await expect(dialog.getByText("You can attach up to 10 files. Remove 1 file to send.")).toBeVisible()
  await expect(send).toBeDisabled()
  await dialog.getByRole("button", { name: "Remove log-11.txt" }).click()
  await expect(send).toBeEnabled()

  // Cancel discards the draft: the form opens empty next time.
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole("button", { name: "More options" }).click()
  await page.getByRole("menuitem", { name: "Send Feedback…" }).click()
  await expect(dialog.getByLabel("Message")).toHaveValue("")
  await expect(dialog.getByRole("list", { name: "Attached files" })).toHaveCount(0)
})
