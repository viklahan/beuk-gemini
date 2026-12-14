/**
 * @extends YEvent<YXmlElement|YXmlText|YXmlFragment>
 * An Event that describes changes on a YXml Element or Yxml Fragment
 */
export class YXmlEvent extends YEvent<YXmlElement<{
    [key: string]: string;
}> | YXmlFragment | YXmlText> {
    /**
     * @param {YXmlElement|YXmlText|YXmlFragment} target The target on which the event is created.
     * @param {Set<string|null>} subs The set of changed attributes. `null` is included if the
     *                   child list changed.
     * @param {Transaction} transaction The transaction instance with which the
     *                                  change was created.
     */
    constructor(target: YXmlElement | YXmlText | YXmlFragment, subs: Set<string | null>, transaction: Transaction);
    /**
     * Whether the children changed.
     * @type {Boolean}
     * @private
     */
    private childListChanged;
    /**
     * Set of all changed attributes.
     * @type {Set<string>}
     */
    attributesChanged: Set<string>;
}
import { YXmlElement } from '../internals.js';
import { YXmlFragment } from '../internals.js';
import { YXmlText } from '../internals.js';
import { YEvent } from '../internals.js';
import { Transaction } from '../internals.js';
