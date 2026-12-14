import type { ReactNode } from "react";
import { Modal } from "antd";
import { LoadFailureContext } from "../utils/loadFailure";

/**
 * Hosts the "playground has been updated" dialog for everything inside it
 * (see utils/loadFailure). Hook form, so the dialog follows the surrounding
 * ConfigProvider theme.
 */
const LoadFailureProvider = ({ children }: { children: ReactNode }) => {
  const [modal, modalContext] = Modal.useModal();
  return (
    <LoadFailureContext.Provider value={modal}>
      {modalContext}
      {children}
    </LoadFailureContext.Provider>
  );
};

export default LoadFailureProvider;
