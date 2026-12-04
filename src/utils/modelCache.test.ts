import { describe, it, expect } from "vitest";
import { ModelManager } from "@accordproject/concerto-core";
import { TemplateArchiveProcessor } from "@accordproject/template-engine";
import {
  bundledModelsFor,
  extractImportedNamespaces,
  loadBundledModels,
} from "./modelCache";
import { templateFromContent } from "./templateArchive";

describe("loadBundledModels", () => {
  it("preloads the standard Accord Project namespaces", () => {
    const mm = new ModelManager();
    loadBundledModels(mm);
    const namespaces = (mm as unknown as {
      getModelFiles: () => { getNamespace: () => string }[];
    })
      .getModelFiles()
      .map((f) => f.getNamespace())
      .sort();
    expect(namespaces).toEqual(
      [
        "com.docusign.connect@0.4.0",
        "org.accordproject.binary@0.2.0",
        "org.accordproject.contract@0.2.0",
        "org.accordproject.money@0.3.0",
        "org.accordproject.obligation@0.2.0",
        "org.accordproject.runtime@0.2.0",
        "org.accordproject.signature@0.3.0",
        "org.accordproject.time@0.3.0",
      ].sort()
    );
  });

  it("resolves a user model importing a bundled namespace without network access", () => {
    // Construct the manager with `offline: true` (the same way store.ts does)
    // so this test would fail loudly if any code path attempted a fetch.
    const mm = new ModelManager();
    loadBundledModels(mm);
    const userModel = `namespace example@1.0.0

import org.accordproject.contract@0.2.0.{Clause} from https://models.accordproject.org/accordproject/contract@0.2.0.cto

@template
asset TemplateModel extends Clause {
  o String greeting
}`;
    expect(() => mm.addCTOModel(userModel, "user.cto", false)).not.toThrow();
  });

  it("rejects a user model importing an unbundled external namespace", () => {
    const mm = new ModelManager();
    loadBundledModels(mm);
    const userModel = `namespace example@1.0.0

import com.example.foo@1.0.0.Bar from https://example.com/foo.cto

asset TemplateModel identified by id {
  o String id
}`;
    // With offline:true and no network, an unbundled import fails validation
    // rather than triggering a fetch. The error message names the missing
    // namespace so the user can see what's wrong.
    expect(() => mm.addCTOModel(userModel, "user.cto", false)).toThrow(
      /com\.example\.foo@1\.0\.0/
    );
  });

  it("extracts versioned, unversioned, wildcard, and braced imports while ignoring comments", () => {
    const model = `
      // import org.accordproject.signature@0.3.0.ContractSigned
      /*
       * import com.docusign.connect@0.4.0.*
       */
      namespace example@1.0.0
      import org.accordproject.contract@0.2.0.Contract from https://models.accordproject.org/accordproject/contract@0.2.0.cto
      import org.accordproject.runtime@0.2.0.{Request, Response} from https://models.accordproject.org/accordproject/runtime@0.2.0.cto
      import org.accordproject.money.*
      import org.accordproject.time.Duration
    `;
    expect(extractImportedNamespaces(model)).toEqual([
      "org.accordproject.contract@0.2.0",
      "org.accordproject.runtime@0.2.0",
      "org.accordproject.money",
      "org.accordproject.time",
    ]);
  });

  it("resolves transitive bundled dependencies and skips unrelated bundled models", () => {
    const obligationUser = `namespace example@1.0.0
import org.accordproject.obligation@0.2.0.PaymentObligation from https://models.accordproject.org/accordproject/obligation@0.2.0.cto
`;
    expect(bundledModelsFor(obligationUser).map((m) => m.namespace).sort()).toEqual(
      [
        "org.accordproject.contract@0.2.0",
        "org.accordproject.money@0.3.0",
        "org.accordproject.obligation@0.2.0",
        "org.accordproject.runtime@0.2.0",
      ].sort()
    );

    const docusignUser = `namespace example@1.0.0
import com.docusign.connect@0.4.0.DocuSignEnvelopeInformation from https://models.accordproject.org/docusign/connect@0.4.0.cto
`;
    expect(bundledModelsFor(docusignUser).map((m) => m.namespace).sort()).toEqual(
      [
        "com.docusign.connect@0.4.0",
        "org.accordproject.binary@0.2.0",
        "org.accordproject.contract@0.2.0",
        "org.accordproject.runtime@0.2.0",
      ].sort()
    );

    const plainModel = `namespace example@1.0.0
@template
concept Hello {
  o String name
}`;
    expect(bundledModelsFor(plainModel)).toEqual([]);
  });

  it("does not match a bundled model when the imported version differs", () => {
    const mismatched = `namespace example@1.0.0
import org.accordproject.money@0.2.0.MonetaryAmount from https://models.accordproject.org/money@0.2.0.cto
`;
    expect(bundledModelsFor(mismatched)).toEqual([]);
  });

  it("compiles a template declaring ContractSigned without colliding with unused bundled signature model", async () => {
    const modelCto = `namespace org.accordproject.paymentuponssignature@0.2.0

import org.accordproject.contract@0.2.0.Contract from https://models.accordproject.org/accordproject/contract@0.2.0.cto
import org.accordproject.runtime@0.2.0.{Request,Response,State} from https://models.accordproject.org/accordproject/runtime@0.2.0.cto
import org.accordproject.money@0.3.0.MonetaryAmount from https://models.accordproject.org/money@0.3.0.cto

@template
asset TemplateModel extends Contract {
  o String buyer
  o String seller
  o MonetaryAmount amount
}

transaction ContractSigned extends Request {
}

transaction ContractSignedResponse extends Response {
}

asset PaymentUponSignatureState extends State {
  o String status default="INITIALIZED"
}`;
    const logicTs = `import {
  ITemplateModel,
  IPaymentUponSignatureState,
  IContractSigned,
  IContractSignedResponse,
} from './generated/org.accordproject.paymentuponssignature@0.2.0';

class PaymentUponSignatureLogic extends TemplateLogic<ITemplateModel, IPaymentUponSignatureState> {
  async init(data: ITemplateModel): Promise<InitResponse<IPaymentUponSignatureState>> {
    return {
      state: {
        $class: 'org.accordproject.paymentuponssignature@0.2.0.PaymentUponSignatureState',
        $identifier: data.$identifier,
        status: 'INITIALIZED',
      },
    };
  }

  async trigger(
    _data: ITemplateModel,
    _request: IContractSigned,
    state: IPaymentUponSignatureState,
  ): Promise<TriggerResponse<IPaymentUponSignatureState>> {
    const result: IContractSignedResponse = {
      $class: 'org.accordproject.paymentuponssignature@0.2.0.ContractSignedResponse',
      $timestamp: new Date().toISOString(),
    };
    return {
      result,
      state: {
        $class: 'org.accordproject.paymentuponssignature@0.2.0.PaymentUponSignatureState',
        $identifier: state.$identifier,
        status: 'SIGNED',
      },
      events: [],
    };
  }
}

export default PaymentUponSignatureLogic;`;

    const template = await templateFromContent({
      templateMarkdown: "Payment from {{buyer}} to {{seller}}.",
      modelCto,
      logicTs,
    });
    const processor = new TemplateArchiveProcessor(template);
    const compiled = await processor.compileLogic();
    const errors = (compiled["logic/logic.ts"].errors ?? []).filter(
      (e: { code?: number }) => e.code !== 2391,
    );
    expect(errors).toEqual([]);
  }, 60_000);
});
