// Throws something away, so it asks once more before it does.
import React, { useState } from 'react';
import { Button, LoadingButton } from '@forge/react';

export const DismissButton = ({ label, running, onDismiss }) => {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button appearance="subtle" isDisabled={running !== null} onClick={() => setAsking(true)}>{label}</Button>;

  const dismiss = async () => {
    await onDismiss();
    setAsking(false);
  };
  // "Go back" comes first: it takes the place of the first button, so a double click is harmless.
  return (
    <>
      <Button appearance="subtle" isDisabled={running !== null} onClick={() => setAsking(false)}>Go back</Button>
      <LoadingButton appearance="warning" isLoading={running === 'dismissNotice'} isDisabled={running !== null} onClick={dismiss}>{`Yes, ${label.toLowerCase()}`}</LoadingButton>
    </>
  );
};
