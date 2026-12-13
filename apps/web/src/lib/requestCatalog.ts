import {cache} from "react";
import {getCatalogOptions} from "./catalog";

// Share the options across metadata, heading and filters within one render.
export const requestCatalogOptions=cache(getCatalogOptions);
