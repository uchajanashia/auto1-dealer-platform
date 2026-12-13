import {headers} from "next/headers";
import {cache} from "react";
import {isLocale} from "./locale";
export const getLocale=cache(async()=>{const value=(await headers()).get("x-auto1-locale");return isLocale(value)?value:"ka";});
