import * as React from "react"
import { FileIcon, PaperclipIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { FeedbackAttachment } from "@/gen/feedback"
import { ipc } from "@/gen/ipc"

// The limits the main process enforces too (src/main/feedback.ts).
const MAX_TEXT_LENGTH = 5000
const MAX_ATTACHMENTS = 10
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
/** Show the character count once the message gets close to the limit. */
const COUNT_FROM = 4500

const CATEGORIES = [
  { label: "Choose a category", value: null },
  { label: "Bug report", value: "bug" },
  { label: "Feature request", value: "feature" },
  { label: "Question", value: "question" },
  { label: "Other", value: "other" },
]

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Help ▸ Send Feedback…: a message, an optional category, an optional email to reply to, and up to
 * ten files. The main process sends it (FeedbackService); this form only checks it first.
 */
export function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [text, setText] = React.useState("")
  const [category, setCategory] = React.useState<string | null>(null)
  const [email, setEmail] = React.useState("")
  const [files, setFiles] = React.useState<FeedbackAttachment[]>([])
  const [pending, setPending] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [picking, setPicking] = React.useState(false)

  // A fresh form each time it opens (Cancel discards the draft).
  React.useEffect(() => {
    if (!open) return
    setText("")
    setCategory(null)
    setEmail("")
    setFiles([])
    setPending(false)
    setFailed(false)
  }, [open])

  const tooMany = files.length > MAX_ATTACHMENTS
  const tooLarge = files.filter((file) => file.size > MAX_ATTACHMENT_BYTES)
  const attachmentsInvalid = tooMany || tooLarge.length > 0
  const canSend = text.trim().length > 0 && !attachmentsInvalid && !pending

  async function attachFiles() {
    setPicking(true)
    try {
      const result = await ipc.feedback.PickAttachments({})
      if (!result.canceled) setFiles((current) => [...current, ...result.files])
    } catch (error) {
      console.warn("Couldn't attach files:", error)
      toast.error("Couldn't attach the files")
    } finally {
      setPicking(false)
    }
  }

  async function send() {
    if (!canSend) return
    setPending(true)
    setFailed(false)
    let result = "failed"
    try {
      const response = await ipc.feedback.Send({
        text: text.trim(),
        category: category ?? "",
        email: email.trim(),
        attachmentIds: files.map((file) => file.id),
      })
      result = response.result
    } catch (error) {
      console.warn("Couldn't send feedback:", error)
    }
    setPending(false)
    if (result === "failed") {
      setFailed(true)
      return
    }
    onOpenChange(false)
    if (result === "sent-without-files") toast.warning("Feedback sent. Files couldn’t be attached.")
    else toast.success("Thanks for your feedback!")
  }

  return (
    <Dialog
      open={open}
      // While sending, the dialog stays open so the outcome has somewhere to show.
      onOpenChange={(next) => (next || !pending) && onOpenChange(next)}
    >
      <DialogContent className="flex flex-col overflow-hidden sm:max-w-lg" showCloseButton={!pending}>
        <form
          className="flex min-h-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void send()
          }}
        >
          <DialogHeader>
            <DialogTitle>Send Feedback</DialogTitle>
            <DialogDescription>Report a problem, ask a question, or tell us what you’d like to see.</DialogDescription>
          </DialogHeader>

          <FieldGroup className="-mx-1 min-h-0 gap-4 overflow-y-auto px-1 py-1">
            <Field>
              <FieldLabel htmlFor="feedback-category">Category</FieldLabel>
              <Select
                items={CATEGORIES}
                value={category}
                disabled={pending}
                onValueChange={(value) => setCategory(value as string | null)}
              >
                <SelectTrigger id="feedback-category" className="w-full max-w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {CATEGORIES.map((item) => (
                      <SelectItem key={item.value ?? "none"} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="feedback-text">Message</FieldLabel>
              <Textarea
                id="feedback-text"
                value={text}
                maxLength={MAX_TEXT_LENGTH}
                rows={6}
                autoFocus
                required
                disabled={pending}
                placeholder="What happened, or what would you like to change?"
                className="min-h-28 max-h-64 resize-none"
                onChange={(event) => setText(event.target.value)}
              />
              {text.length >= COUNT_FROM && (
                <FieldDescription>
                  {text.length.toLocaleString()} of {MAX_TEXT_LENGTH.toLocaleString()} characters
                </FieldDescription>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="feedback-email">Email (optional)</FieldLabel>
              <Input
                id="feedback-email"
                type="email"
                value={email}
                autoComplete="email"
                spellCheck={false}
                disabled={pending}
                placeholder="you@example.com"
                onChange={(event) => setEmail(event.target.value)}
              />
              <FieldDescription>Only used to reply to you.</FieldDescription>
            </Field>

            <Field data-invalid={attachmentsInvalid || undefined}>
              {/* A title, not a label: a label for the button would replace its own name. */}
              <FieldTitle>Attachments</FieldTitle>
              {files.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label="Attached files">
                  {files.map((file) => {
                    const large = file.size > MAX_ATTACHMENT_BYTES
                    return (
                      <li key={file.id}>
                        <Attachment size="sm" state={large ? "error" : "done"} className="w-full">
                          <AttachmentMedia>
                            <FileIcon />
                          </AttachmentMedia>
                          <AttachmentContent>
                            <AttachmentTitle>{file.name}</AttachmentTitle>
                            <AttachmentDescription>
                              {large ? `${formatSize(file.size)} — larger than 20 MB` : formatSize(file.size)}
                            </AttachmentDescription>
                          </AttachmentContent>
                          <AttachmentActions>
                            <AttachmentAction
                              aria-label={`Remove ${file.name}`}
                              disabled={pending}
                              onClick={() => setFiles((current) => current.filter((other) => other.id !== file.id))}
                            >
                              <XIcon />
                            </AttachmentAction>
                          </AttachmentActions>
                        </Attachment>
                      </li>
                    )
                  })}
                </ul>
              )}
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending || picking}
                  onClick={() => void attachFiles()}
                >
                  <PaperclipIcon data-icon="inline-start" />
                  Attach Files…
                </Button>
              </div>
              {tooMany && (
                <FieldError>
                  You can attach up to {MAX_ATTACHMENTS} files. Remove {files.length - MAX_ATTACHMENTS}{" "}
                  {files.length - MAX_ATTACHMENTS === 1 ? "file" : "files"} to send.
                </FieldError>
              )}
              {tooLarge.length > 0 && (
                <FieldError>
                  {tooLarge.length === 1
                    ? `“${tooLarge[0].name}” is larger than 20 MB. Remove it to send.`
                    : `${tooLarge.map((file) => `“${file.name}”`).join(", ")} are larger than 20 MB. Remove them to send.`}
                </FieldError>
              )}
              {!attachmentsInvalid && (
                <FieldDescription>Screenshots or logs, up to {MAX_ATTACHMENTS} files of 20 MB each.</FieldDescription>
              )}
            </Field>

            {failed && (
              <Alert variant="destructive">
                <AlertTitle>Couldn’t send your feedback</AlertTitle>
                <AlertDescription>Check your internet connection and try again.</AlertDescription>
              </Alert>
            )}
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSend}>
              {pending && <Spinner data-icon="inline-start" />}
              {failed ? "Try Again" : "Send"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
