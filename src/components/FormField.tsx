import { IonInput } from '@ionic/react';
import type { ComponentProps, Ref } from 'react';

type IonInputElement = HTMLIonInputElement;

interface FormFieldProps {
  /** Base id; the input gets `id`, the error `${id}-error`, and data-testid defaults to `id`. */
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  type?: ComponentProps<typeof IonInput>['type'];
  autocomplete?: ComponentProps<typeof IonInput>['autocomplete'];
  inputMode?: ComponentProps<typeof IonInput>['inputmode'];
  inputRef?: Ref<IonInputElement>;
}

/** Labelled input with an associated, announced error message. */
const FormField: React.FC<FormFieldProps> = ({
  id,
  label,
  value,
  onChange,
  error,
  type = 'text',
  autocomplete,
  inputMode,
  inputRef,
}) => {
  const errorId = `${id}-error`;
  return (
    <div className="form-field">
      <IonInput
        ref={inputRef}
        id={id}
        data-testid={id}
        label={label}
        labelPlacement="stacked"
        fill="outline"
        type={type}
        value={value}
        autocomplete={autocomplete}
        inputmode={inputMode}
        className={error ? 'ion-invalid ion-touched' : ''}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        onIonInput={(event) => onChange(String(event.detail.value ?? ''))}
      />
      {error && (
        <p id={errorId} className="form-error" role="alert" data-testid={errorId}>
          {error}
        </p>
      )}
    </div>
  );
};

export default FormField;
