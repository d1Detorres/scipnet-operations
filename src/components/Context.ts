import {createContext,useContext} from 'react';
import type {Account,Config,Payload} from '../lib/types';
export interface OperationsContext {
 account:Account;config:Config;org:string;stamp:number;
 refresh:()=>void;
 mutate:<T=object>(action:string,extra?:Payload)=>Promise<T>;
 path:(view:string)=>string;
 can:(permission:string)=>boolean;
}
export const Operations=createContext<OperationsContext|null>(null);
export function useOps(){const value=useContext(Operations);if(!value)throw new Error('Organization context unavailable');return value;}
