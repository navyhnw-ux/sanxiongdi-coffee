"use client";

import type { ReactNode } from "react";

type ButtonProps = {
  children: ReactNode;
  type?: "button" | "submit";
  tone?: "primary" | "plain";
  disabled?: boolean;
  busy?: boolean;
  onClick?: () => void;
};

/** iPad 工作台按钮。不改 Web 工作台组件。 */
export function TabletButton({
  children,
  type = "button",
  tone = "plain",
  disabled,
  busy,
  onClick,
}: ButtonProps) {
  return (
    <button
      type={type}
      className={tone === "primary" ? "tablet-button is-primary" : "tablet-button"}
      disabled={disabled || busy}
      onClick={onClick}
    >
      {busy ? "正在处理…" : children}
    </button>
  );
}

export function TabletField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="tablet-field">
      {label}
      {children}
    </label>
  );
}

export function TabletDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  disabled,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="tablet-dialog-layer" role="presentation">
      <section className="tablet-dialog" role="dialog" aria-modal="true" aria-labelledby="tablet-dialog-title">
        <h2 id="tablet-dialog-title" className="text-base font-medium">{title}</h2>
        <p className="text-sm text-text-secondary">{body}</p>
        <div className="flex gap-2">
          <TabletButton onClick={onCancel}>取消</TabletButton>
          <TabletButton tone="primary" busy={busy} disabled={disabled} onClick={onConfirm}>
            {confirmLabel}
          </TabletButton>
        </div>
      </section>
    </div>
  );
}
