import * as playground from "./playground";
import * as helloworld from "./helloworld";
import * as formulanow from "./formulanow";
import * as join from "./join";
import * as clause from "./clause";
import * as list from "./list";
import * as optional from "./optional";
import * as markdown from "./markdown";
import * as formula from "./formula";
import * as clausecondition from "./clausecondition";
import * as invitation from "./invitation";
import * as announcement from "./announcement";
import * as blank from "./blank";
import * as paymentReceipt from './paymentReceipt';
import * as employmentOffer from "./employmentOffer";
import * as nda from "./nda";
import * as counterLogic from "./counterLogic";
import * as latePaymentPenalty from "./latePaymentPenalty";
import * as consultingAgreement from "./consultingAgreement";
import * as residentialLease from "./residentialLease";
import * as perishableGoods from "./perishableGoods";
import * as copyrightLicense from "./copyrightLicense";

export type Sample = {
  NAME: string;
  MODEL: string;
  TEMPLATE: string;
  DATA: object;
  /** Optional TypeScript logic string. When present, the Logic Editor and Contract Runner panels are activated. */
  LOGIC?: string;
  /** Default request JSON shown in the Contract Runner request editor (only used when LOGIC is set). */
  REQUEST?: object;
};

/**
 * Request Simulate starts with when a sample ships none. Samples with logic
 * that need a different payload provide their own `REQUEST`.
 */
export const DEFAULT_REQUEST_JSON = `{
  "$class": "org.acme.counter@1.0.0.CounterRequest",
  "increment": 1
}`;

/** The Request JSON a sample starts with; also the baseline for unsaved-change checks. */
export const requestJsonForSample = (sample: Sample): string =>
  sample.REQUEST ? JSON.stringify(sample.REQUEST, null, 2) : DEFAULT_REQUEST_JSON;

export const SAMPLES: Array<Sample> = [
  playground,
  consultingAgreement,
  residentialLease,
  copyrightLicense,
  perishableGoods,
  latePaymentPenalty,
  counterLogic,   // Logic sample — listed near the top to showcase the new feature
  helloworld,
  employmentOffer,
  formula,
  formulanow,
  join,
  nda,
  clause,
  clausecondition,
  invitation,
  announcement,
  blank,
  list,
  optional,
  markdown,
  paymentReceipt
];
