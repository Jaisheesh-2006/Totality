// Throws something away, so it asks once more before it does.
import React, { useState } from 'react';
import { Button, ButtonGroup, LoadingButton } from '@forge/react';

export const DismissButton = ({ label, running, onDismiss }) => {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button appearance="subtle" isDisabled={running !== null} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <ButtonGroup label="Are you sure?">
      <LoadingButton appearance="warning" isLoading={running === 'dismissNotice'} isDisabled={running !== null} onClick={onDismiss}>{`Yes, ${label.toLowerCase()}`}</LoadingButton>
      <Button appearance="subtle" isDisabled={running !== null} onClick={() => setAsking(false)}>Go back</Button>
    </ButtonGroup>
  );
};
