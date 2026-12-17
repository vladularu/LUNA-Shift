import { forwardRef, useState } from "react";
import { Keyboard, Modal, type TextInputProps } from "react-native";
import { NumberSheet, type NumberOptions } from "./number-sheet";
import { TextEditor } from "./text-editor";
import { TextInput } from "./text";

export type NumberInputProps = TextInputProps & {
  readonly numberEditor?: NumberOptions;
  readonly textEditorTitle?: string;
};

// Keep native refs so an existing row tap, pencil or validation focus opens the same editor.
export const NumberInput = forwardRef<TextInput, NumberInputProps>(function NumberInput(
  { numberEditor, textEditorTitle, ...props },
  ref,
) {
  const [open, setOpen] = useState(false);
  const decimal = props.keyboardType === "decimal-pad";
  const numeric = decimal || props.keyboardType === "number-pad";
  if ((!numeric && !textEditorTitle) || !props.onChangeText)
    return <TextInput ref={ref} {...props} />;
  return (
    <>
      <TextInput
        {...props}
        ref={ref}
        showSoftInputOnFocus={false}
        inputAccessoryViewButtonLabel={undefined}
        returnKeyType="default"
        contextMenuHidden
        caretHidden
        selectionColor="transparent"
        selectTextOnFocus={false}
        onFocus={(event) => {
          if (props.editable === false || props.readOnly) return;
          props.onFocus?.(event);
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      {open && !numeric && textEditorTitle ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setOpen(false)}
        >
          <TextEditor
            title={textEditorTitle}
            value={props.value ?? ""}
            maxLength={props.maxLength}
            multiline={props.multiline}
            placeholder={props.placeholder}
            autoCapitalize={props.autoCapitalize}
            autoCorrect={props.autoCorrect}
            autoComplete={props.autoComplete}
            textContentType={props.textContentType}
            onCancel={() => setOpen(false)}
            onConfirm={(next) => {
              setOpen(false);
              if (props.editable !== false && !props.readOnly) props.onChangeText?.(next);
            }}
          />
        </Modal>
      ) : open ? (
        <NumberSheet
          title={props.accessibilityLabel ?? "Zahl eingeben"}
          initial={props.value ?? ""}
          precision={decimal ? 2 : 0}
          maxLength={props.maxLength}
          {...numberEditor}
          onClose={(value) => {
            setOpen(false);
            if (value !== undefined && props.editable !== false && !props.readOnly)
              props.onChangeText?.(value);
          }}
        />
      ) : null}
    </>
  );
});
