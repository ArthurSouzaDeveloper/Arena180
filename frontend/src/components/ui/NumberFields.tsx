import { InputHTMLAttributes, ReactNode, useEffect, useRef, useState } from "react";
import { Input } from "./Field";
import { isValidPhone, maskPhone, moneyFromApi, moneyToApi, PHONE_INVALID, sanitizeMoney } from "../../lib/masks";

type Base = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max"> & {
  label?: ReactNode;
  hint?: ReactNode;
  className?: string;
};

/**
 * Keeps the browser's own validation message in step with ours, and shows it
 * under the field once the person leaves it or tries to submit.
 */
function useValidity(message: string | null) {
  const ref = useRef<HTMLInputElement>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    ref.current?.setCustomValidity(message ?? "");
  }, [message]);
  return {
    ref,
    error: touched && message ? message : undefined,
    handlers: { onBlur: () => setTouched(true), onInvalid: () => setTouched(true) },
  };
}

/** Brazilian phone: masks while typing and accepts only DDD + 8 or 9 digits. */
export function PhoneInput({ value, onValueChange, onBlur, ...rest }: Base & { value: string; onValueChange: (v: string) => void }) {
  const masked = maskPhone(value);
  const v = useValidity(masked && !isValidPhone(masked) ? PHONE_INVALID : null);
  return (
    <Input
      ref={v.ref}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="(11) 98888-7777"
      {...rest}
      value={masked}
      error={v.error}
      onChange={(e) => onValueChange(maskPhone(e.target.value))}
      onInvalid={v.handlers.onInvalid}
      onBlur={(e) => {
        v.handlers.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

/**
 * Money in reais. Accepts only digits and a decimal comma (two places at
 * most). `value` and `onValueChange` use the API form, with a dot: "1234.50".
 */
export function MoneyInput({
  value,
  onValueChange,
  min,
  max = 100000,
  onBlur,
  ...rest
}: Base & { value: string; onValueChange: (v: string) => void; min?: number; max?: number }) {
  const [display, setDisplay] = useState(() => moneyFromApi(value));
  // Follows changes made from outside (a reset, a default price filled in).
  useEffect(() => {
    const norm = (x: string) => (x === "" ? "" : String(Number(x)));
    if (norm(moneyToApi(display)) !== norm(String(value ?? ""))) setDisplay(moneyFromApi(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const n = display ? Number(moneyToApi(display)) : null;
  const message =
    n === null ? null : min !== undefined && n < min ? (min > 0 ? "Informe um valor maior que zero." : "Valor inválido.") : n > max ? `Valor máximo: ${moneyFromApi(max)}.` : null;
  const v = useValidity(message);

  return (
    <Input
      ref={v.ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder="0,00"
      {...rest}
      value={display}
      error={v.error}
      onChange={(e) => {
        const next = sanitizeMoney(e.target.value, String(Math.floor(max)).length);
        setDisplay(next);
        onValueChange(moneyToApi(next));
      }}
      onInvalid={v.handlers.onInvalid}
      onBlur={(e) => {
        if (display) setDisplay(moneyFromApi(moneyToApi(display)));
        v.handlers.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

/** Whole numbers only (quantities, minutes, scores), within min and max. */
export function IntegerInput({
  value,
  onValueChange,
  min = 0,
  max,
  onBlur,
  ...rest
}: Base & { value: string | number; onValueChange: (v: string) => void; min?: number; max: number }) {
  const str = String(value ?? "");
  const n = str === "" ? null : Number(str);
  const message = n === null ? null : n < min ? `Mínimo: ${min}.` : n > max ? `Máximo: ${max}.` : null;
  const v = useValidity(message);
  return (
    <Input
      ref={v.ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={String(max).length}
      {...rest}
      value={str}
      error={v.error}
      onChange={(e) => onValueChange(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, String(max).length))}
      onInvalid={v.handlers.onInvalid}
      onBlur={(e) => {
        v.handlers.onBlur();
        onBlur?.(e);
      }}
    />
  );
}
