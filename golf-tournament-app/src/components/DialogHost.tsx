import React, { useEffect, useState } from 'react';
import { Button, Dialog } from './ui';
import { DialogRequest, setDialogHost } from '../utils/notify';

// Shows the messages and questions from showAlert and confirmAction. Only mounted while there is one,
// so it always opens on top of any pop-up that's already showing.
export default function DialogHost() {
  const [request, setRequest] = useState<DialogRequest | null>(null);

  useEffect(() => {
    setDialogHost(setRequest);
    return () => setDialogHost(null);
  }, []);

  if (!request) return null;
  const { title, message, onConfirm, confirmLabel, cancelLabel = 'Cancel', destructive } = request;
  const close = () => setRequest(null);

  return (
    <Dialog
      visible
      onClose={close}
      title={title}
      subtitle={message}
      actions={onConfirm ? (
        <>
          <Button variant="secondary" label={cancelLabel} onPress={close} style={{ flex: 1 }} />
          <Button variant={destructive ? 'danger' : 'primary'} label={confirmLabel || 'OK'} onPress={() => { close(); onConfirm(); }} style={{ flex: 1 }} />
        </>
      ) : (
        <Button label="OK" onPress={close} style={{ flex: 1 }} />
      )}
    />
  );
}
