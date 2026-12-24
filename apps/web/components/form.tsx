"use client";

import { type ComponentProps, createContext, type ReactNode, type SubmitEvent, useContext, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ApiError } from "@/lib/api";

/** Messages by field name. The empty name is for the form as a whole. */
type Errors = Record<string, string>;
const ErrorsContext = createContext<Errors>({});

/** Mistakes that have an error code of their own, and the field they belong to. */
const FIELD_OF: Record<string, string> = { UNKNOWN_ALLERGEN: "allergens", EMAIL_TAKEN: "email" };

function errorsFrom(thrown: unknown): Errors {
  if (!(thrown instanceof ApiError)) throw thrown;
  const fields = Object.entries(thrown.details.fields ?? {}).map(([name, messages]) => [name, messages.join(". ")] as const);
  return fields.length > 0 ? Object.fromEntries(fields) : { [FIELD_OF[thrown.code ?? ""] ?? ""]: thrown.message };
}

type FormProps = { send: (values: Record<string, string>) => Promise<void>; button: string; children: ReactNode };

/** Shows each mistake next to its field, whether the browser or the API found it, and keeps what was typed. */
export function Form({ send, button, children }: FormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  /** Fields typed in since. Their mistakes are no longer shown, and are looked for again on sending. */
  const [changed, setChanged] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(), [errors]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setChanged([]);
    const inputs = [...event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")];
    const wrong = inputs.filter((input) => !input.validity.valid);
    setErrors(Object.fromEntries(wrong.map((input) => [input.name, input.validationMessage])));
    if (wrong.length > 0) return;
    setSending(true);
    try {
      await send(Object.fromEntries(inputs.map((input) => [input.name, input.type === "checkbox" && !input.checked ? "" : input.value])));
    } catch (error) {
      setErrors(errorsFrom(error));
    }
    setSending(false);
  }

  return (
    // The method only matters before the script has loaded: a GET would put the password in the address.
    <form ref={form} method="post" noValidate onSubmit={(event) => void submit(event)} onChange={({ target }) => setChanged((before) => [...before, (target as unknown as HTMLInputElement).name])}>
      <ErrorsContext value={Object.fromEntries(Object.entries(errors).filter(([name]) => !changed.includes(name)))}>
        <FieldGroup>
          {children}
          <FieldError>{errors[""]}</FieldError>
          <Button type="submit" disabled={sending} focusableWhenDisabled>
            {sending ? "One moment…" : button}
          </Button>
        </FieldGroup>
      </ErrorsContext>
    </form>
  );
}

type FormFieldProps = { name: string; label: string; hint?: string } & (
  | ({ options: Record<string, string> } & ComponentProps<typeof NativeSelect>)
  | ({ options?: undefined } & ComponentProps<typeof Input>)
);

export function FormField({ name, label, hint, ...props }: FormFieldProps) {
  const error = useContext(ErrorsContext)[name];
  const id = useId(); // two forms on a page may both have an address
  const shared = {
    id,
    name,
    "aria-invalid": Boolean(error),
    "aria-describedby": [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
  };
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {props.options ? (
        <NativeSelect defaultValue={props.value === undefined ? "" : undefined} {...props} {...shared}>
          <NativeSelectOption value="" disabled>
            Choose one
          </NativeSelectOption>
          {Object.entries(props.options).map(([value, text]) => (
            <NativeSelectOption key={value} value={value}>
              {text}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <Input {...props} {...shared} />
      )}
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
