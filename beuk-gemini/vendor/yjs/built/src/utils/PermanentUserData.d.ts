export class PermanentUserData {
    /**
     * @param {Doc} doc
     * @param {YMap<any>} [storeType]
     */
    constructor(doc: Doc, storeType?: YMap<any>);
    yusers: YMap<any>;
    doc: Doc;
    /**
     * Maps from clientid to userDescription
     *
     * @type {Map<number,string>}
     */
    clients: Map<number, string>;
    dss: Map<string, DeleteSet>;
    /**
     * @param {Doc} doc
     * @param {number} clientid
     * @param {string} userDescription
     * @param {Object} conf
     * @param {function(Transaction, DeleteSet):boolean} [conf.filter]
     */
    setUserMapping(doc: Doc, clientid: number, userDescription: string, { filter }?: {
        filter?: (arg0: Transaction, arg1: DeleteSet) => boolean;
    }): void;
    /**
     * @param {number} clientid
     * @return {any}
     */
    getUserByClientId(clientid: number): any;
    /**
     * @param {ID} id
     * @return {string | null}
     */
    getUserByDeletedId(id: ID): string | null;
}
import { YMap } from '../internals.js';
import { Doc } from '../internals.js';
import { DeleteSet } from '../internals.js';
import { Transaction } from '../internals.js';
import { ID } from '../internals.js';
