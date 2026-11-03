import type { RawRow, RawTables } from '../src/index.ts';

export function sourceFixture(): RawTables {
  const placement = (ZID: number, ZPARENT_ID: number, ZTYPE = 'D', extra: RawRow = {}): RawRow => ({
    Z_PK: ZID + 8000, ZID, ZPARENT_ID, ZTYPE, ZGRID_SIZE: 40, ZROW_INDEX: 0, ZCOLUMN_INDEX: 0,
    ZROW_SIZE: 1, ZCOLUMN_SIZE: 1, ZPICTURE_ID: 700, ZLEVEL_ID: ZID, ZLANGUAGE: 'en_in',
    ZIS_ENABLED: 1, ZEXTRA_PROPS: '', ZACTION_TYPE: null, ZACTION_DATA: null, ZPOINTER: 0, ...extra,
  });
  return {
    ZPICTURE: [{ Z_PK: 1, ZID: 700, ZTAG_NAME: 'Picture label', ZCOLOR: 'noun', ZIMAGE: 'missing.png', ZPOS: 'noun', UNKNOWN: 'keep' }],
    ZPAGESET: [
      placement(10, -1, 'D', { ZTAG_NAME: 'Structural root' }),
      placement(100, 10, 'D', { ZTAG_NAME: 'Home', ZLEVEL_ID: 900 }),
      placement(200, 100, 'D', { ZTAG_NAME: 'Colors' }),
      placement(300, 100, 'D', { ZTAG_NAME: 'Clothes', ZCOLUMN_INDEX: 1 }),
      placement(301, 300, 'D', { ZTAG_NAME: 'Linked Colors', ZPOINTER: 200 }),
      placement(201, 200, 'T', { ZTAG_NAME: 'blue', ZROW_INDEX: 7, ZEXTRA_PROPS: '[{"audioData":"blue"},{"unknown":{"retain":true}},{"audioData":"custom_audio/blue.mp3"}]' }),
      placement(202, 200, 'T', { ZTAG_NAME: '', ZCOLUMN_INDEX: 1, ZIS_ENABLED: 0 }),
      placement(203, 200, 'T', { ZTAG_NAME: 'jump', ZCOLUMN_INDEX: 2, ZACTION_TYPE: 'jumptopage', ZACTION_DATA: '[{"identifier":300},{"linkedPagesetId":null}]' }),
      placement(24, -1, 'D', { ZGRID_SIZE: 24 }),
      placement(101, 24, 'D', { ZGRID_SIZE: 24, ZLEVEL_ID: 900, ZTAG_NAME: 'Home 24' }),
    ],
    ZROOTPAGE: [{ ZPAGESET_ID: 10, ZGRID_SIZE: 40, ZLANGUAGE: 'en_in' }, { ZPAGESET_ID: 24, ZGRID_SIZE: 24, ZLANGUAGE: 'en_in' }],
    ZPAGESETOVERRIDES: [{ ZPAGESET_ID: 201, ZLINKED_PAGESET_ID: 301, ZROW_INDEX: 0, ZCOLUMN_INDEX: 4, ZIS_ENABLED: 1 }, { ZPAGESET_ID: 202, ZLINKED_PAGESET_ID: 301, ZIS_ENABLED: 1 }],
    ZQUICKACCESSCONTENT: [{ Z_PK: 1, Z_DATA_IDENTIFIER: 9, Z_QUICK_TEXT: 'Please help', Z_FOLDER_IDENTIFIER: 6 }],
    ZQUICKACCESSFOLDERS: [{ Z_FOLDER_IDENTIFIER: 6, Z_FOLDER_NAME: 'Useful' }],
    FUTURE_TABLE: [{ opaque: { $blob: 'AAEC' }, wide: { $int64: '9223372036854775807' } }],
  };
}
export const sourceSettings = { root_identifier: 100, picture_per_screen: 40, app_language: 'en_in', future_setting: ['retained'] };
