import type { ReactNode } from "react";
import { useTx } from "@/lib/dvs/tx";
import { Btn, Sheet } from "../ui";

/** A small yes / no sheet for actions that replace or remove something. */
export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const L = useTx();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2 pb-3">
          <Btn className="flex-1" onClick={onClose}>
            {L("Cancel", "ביטול")}
          </Btn>
          <Btn
            className="flex-1"
            tone={danger ? "danger" : "accent"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Btn>
        </div>
      }
    >
      <p className="text-sm text-muted">{body}</p>
      {children}
    </Sheet>
  );
}
