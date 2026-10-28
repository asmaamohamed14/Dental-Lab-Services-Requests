/**
 * Cross-environment Dataverse CRUD.
 *
 * This code app is deployed to one Dataverse environment (its "home" environment),
 * but every table it works with actually lives in a second, separate environment
 * (TARGET_ORG below). The per-table generated services in `src/generated/services`
 * (e.g. `Dl_caserequestsService.create`) always write to the app's home environment
 * no matter what connection/URL you pass them — that's a hard limitation of the
 * generated single-environment client, not a config mistake.
 *
 * The fix is the shared, connector-level `MicrosoftDataverseService`, which exposes
 * generic `...WithOrganization` operations that take the target environment's URL as
 * an explicit argument at call time (the same connector Power Automate flows use).
 * `makeCrossOrgTable` wraps those generic operations into a per-table object with the
 * same shape (`create` / `update` / `delete` / `get` / `getAll`) as the generated
 * per-table services, so callers don't need to change how they use it — only where
 * they import it from.
 */
import { MicrosoftDataverseService } from '../generated/services/MicrosoftDataverseService';
import type { IOperationResult } from '@microsoft/power-apps/data';
import { deserializeMultiSelectPicklistFields, serializeMultiSelectPicklistFields } from '@microsoft/power-apps/data';
import type { IGetAllOptions, IGetOptions } from '../generated/models/CommonModels';

/** The Dataverse environment every table actually lives in — NOT this app's home environment. */
// export const TARGET_ORG = 'https://org19eaa06a.crm4.dynamics.com';
export const TARGET_ORG = 'https://org319b4ea9.crm4.dynamics.com';

/**
 * The connector's `@odata.nextLink` wraps the real Dataverse continuation query inside
 * its own `next` invoke-endpoint URL, URL-encoded. Unwrap it to get the `$skiptoken`
 * needed to fetch the following page. Returns undefined when there is no further page.
 */
function unwrapSkipToken(nextLink: string | undefined): string | undefined {
  if (!nextLink) return undefined;
  try {
    const outerUrl = new URL(nextLink);
    const innerQueryString = outerUrl.searchParams.get('next');
    if (!innerQueryString) return undefined;
    const questionIdx = innerQueryString.indexOf('?');
    if (questionIdx === -1) return undefined;
    const innerParams = new URLSearchParams(innerQueryString.substring(questionIdx + 1));
    return innerParams.get('$skiptoken') ?? undefined;
  } catch {
    return undefined;
  }
}

interface ListPage {
  value?: Record<string, unknown>[];
  '@odata.nextLink'?: string;
}

export interface CrossOrgTable<TRow, TCreate> {
  create(record: TCreate): Promise<IOperationResult<TRow>>;
  update(id: string, changedFields: Partial<TCreate>): Promise<IOperationResult<TRow>>;
  delete(id: string): Promise<void>;
  get(id: string, options?: IGetOptions): Promise<IOperationResult<TRow>>;
  getAll(options?: IGetAllOptions): Promise<IOperationResult<TRow[]>>;
}

/**
 * Build a per-table CRUD client that always targets `TARGET_ORG`, regardless of which
 * environment this code app is deployed to.
 *
 * @param entitySet the table's plural logical name (entity set), e.g. `dl_caserequests`
 * @param multiSelectFields names of any MultiSelectPicklist columns on this table
 */
export function makeCrossOrgTable<TRow, TCreate = Partial<TRow>>(
  entitySet: string,
  multiSelectFields: readonly string[] = [],
): CrossOrgTable<TRow, TCreate> {
  return {
    async create(record) {
      const body = serializeMultiSelectPicklistFields(record as unknown as Record<string, unknown>, multiSelectFields);
      const result = (await MicrosoftDataverseService.CreateRecordWithOrganization(
        'return=representation',
        'application/json',
        TARGET_ORG,
        entitySet,
        body,
      )) as unknown as IOperationResult<Record<string, unknown>>;
      if (result.success && result.data) {
        deserializeMultiSelectPicklistFields(result.data, multiSelectFields);
      }
      return result as unknown as IOperationResult<TRow>;
    },

    async update(id, changedFields) {
      const body = serializeMultiSelectPicklistFields(
        changedFields as unknown as Record<string, unknown>,
        multiSelectFields,
      );
      const result = (await MicrosoftDataverseService.UpdateRecordWithOrganization(
        'return=representation',
        'application/json',
        TARGET_ORG,
        entitySet,
        id,
        body,
      )) as unknown as IOperationResult<Record<string, unknown>>;
      if (result.success && result.data) {
        deserializeMultiSelectPicklistFields(result.data, multiSelectFields);
      }
      return result as unknown as IOperationResult<TRow>;
    },

    async delete(id) {
      const result = await MicrosoftDataverseService.DeleteRecordWithOrganization(TARGET_ORG, entitySet, id);
      if (!result.success) {
        throw new Error(JSON.stringify(result.error));
      }
    },

    async get(id, options) {
      const $select = options?.select?.join(',');
      const result = (await MicrosoftDataverseService.GetItemWithOrganization(
        'return=representation',
        'application/json',
        TARGET_ORG,
        entitySet,
        id,
        undefined,
        undefined,
        $select,
      )) as unknown as IOperationResult<Record<string, unknown>>;
      if (result.success && result.data) {
        deserializeMultiSelectPicklistFields(result.data, multiSelectFields);
      }
      return result as unknown as IOperationResult<TRow>;
    },

    async getAll(options) {
      const $select = options?.select?.join(',');
      const $filter = options?.filter;
      const $orderby = options?.orderBy?.join(',');
      const pageSize = options?.maxPageSize ?? 5000;
      // Per the connector's pagination guidance: never pass $top when the goal is "all
      // rows" — Dataverse then omits @odata.nextLink even when more rows exist. Page
      // size is controlled through `prefer` instead. Deliberately NOT requesting
      // formatted-value annotations here — the app resolves display values itself
      // (see lib/refs.ts) and that annotation roughly doubles payload size on
      // lookup/choice-heavy tables like dl_caserequests for data nothing reads.
      const prefer = `odata.maxpagesize=${pageSize}`;
      const useTop = options?.top !== undefined;

      const all: Record<string, unknown>[] = [];
      let skiptoken: string | undefined;
      // Hard safety net against a runaway loop: if the connector ever hands
      // back a `nextLink` whose skiptoken doesn't actually advance (seen in
      // the wild as a source of apps stuck re-fetching the same page
      // hundreds of times — hundreds of requests, tens of MB of duplicate
      // data, and a load that only ever "finishes" once something else gives
      // up), stop as soon as the token repeats, and never loop more than a
      // sane number of pages regardless.
      const seenSkiptokens = new Set<string>();
      const MAX_PAGES = 200; // 200 * 5000/page = 1,000,000 rows — far beyond any realistic table here
      let pageCount = 0;

      for (;;) {
        const result = await MicrosoftDataverseService.ListRecordsWithOrganization(
          TARGET_ORG,
          entitySet,
          useTop ? undefined : prefer,
          'application/json',
          undefined,
          undefined,
          $select,
          $filter,
          $orderby,
          undefined,
          undefined,
          useTop ? options?.top : undefined,
          skiptoken,
        );

        if (!result.success) {
          return result as unknown as IOperationResult<TRow[]>;
        }

        const page = result.data as unknown as ListPage;
        all.push(...(page?.value ?? []));
        pageCount += 1;

        if (useTop) break;
        const nextToken = unwrapSkipToken(page?.['@odata.nextLink']);
        if (!nextToken) break;
        if (seenSkiptokens.has(nextToken) || pageCount >= MAX_PAGES) {
          console.warn(
            `[crossOrgDataverse] getAll(${entitySet}): stopping pagination — ` +
              (pageCount >= MAX_PAGES
                ? `hit the ${MAX_PAGES}-page safety cap`
                : 'the server returned a repeated/non-advancing skiptoken') +
              '. Returning what was fetched so far instead of looping indefinitely.',
          );
          break;
        }
        seenSkiptokens.add(nextToken);
        skiptoken = nextToken;
      }

      all.forEach((record) => deserializeMultiSelectPicklistFields(record, multiSelectFields));

      return { success: true, data: all as unknown as TRow[] } as IOperationResult<TRow[]>;
    },
  };
}
