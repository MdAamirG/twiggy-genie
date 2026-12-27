import "react";

declare module "react" {
  interface CSSProperties {
    /** An item's place in a list, for the `stagger` utility. */
    "--i"?: number;
  }
}
