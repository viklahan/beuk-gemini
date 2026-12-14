export const structGCRefNumber: 0;
/**
 * @private
 */
export class GC extends AbstractStruct {
    delete(): void;
    /**
     * @param {GC} right
     * @return {boolean}
     */
    mergeWith(right: GC): boolean;
    /**
     * @param {UpdateEncoderV1 | UpdateEncoderV2} encoder
     * @param {number} offset
     */
    write(encoder: UpdateEncoderV1 | UpdateEncoderV2, offset: number): void;
    /**
     * @param {Transaction} transaction
     * @param {StructStore} store
     * @return {null | number}
     */
    getMissing(transaction: Transaction, store: StructStore): null | number;
}
import { AbstractStruct } from '../internals.js';
import { UpdateEncoderV1 } from '../internals.js';
import { UpdateEncoderV2 } from '../internals.js';
import { Transaction } from '../internals.js';
import { StructStore } from '../internals.js';
