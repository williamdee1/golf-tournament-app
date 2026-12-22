// Messages and "are you sure?" questions, shown by src/components/DialogHost.tsx

export type DialogRequest = {
  title: string;
  message?: string;
  // Without onConfirm it's just a message with an OK button
  onConfirm?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

let host: ((request: DialogRequest) => void) | null = null;
export const setDialogHost = (show: typeof host) => { host = show; };

export const showAlert = (title: string, message?: string) => host?.({ title, message });

export const confirmAction = (request: DialogRequest & { onConfirm: () => void }) => host?.(request);
