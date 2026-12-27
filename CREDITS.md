# 에셋 출처와 라이선스 (CREDITS)

순위탑: Rank Spire의 모든 그래픽·효과음·음악은 **자체 제작 에셋팩(원본 `downloads/` 무수정)** 에서
필요한 부분만 경량 추출해 `public/assets/` 에 복사한 것입니다. 외부 이미지, 원작 게임 리소스,
생성형 AI 이미지·오디오는 0건입니다. 각 팩의 전체 라이선스 원문은 `public/assets/licenses/` 에 있습니다.

| 사용처 | 원본 에셋팩 | 추출 내용 (`public/assets/` 기준) |
|---|---|---|
| 히어로·수호자 스프라이트 | **6호** `assetpack_hero_sprites_free_sample.zip` (`6호 3D 히어로 스프라이트`, 기사·협객·천마) | `heroes/{knight,wuxia,cheonma}.webp` — idle·run·attack·hit·death·cast 6모션 × 4방향(42프레임×4)을 144×144 셀(21×8 배열)로 재패킹. 모션별 자동 카메라 줌을 발 위치 기준으로 되돌려 한 캐릭터 스케일로 통일. `heroes/heroes.json` 메타. `heroes/portraits/*.png` 초상 3종. |
| 전투·마법 VFX | **11호** `assetpack_vfx_free_sample.zip` + 보유 풀팩(v1) | `vfx/{id}.webp` 26종(128px 시트) + `vfx/vfx.json` — slash_horizontal/diagonal/cross, whirlwind, fireball, flame_explosion, red_spark_burst, fire_whirl, lightning_strike, chain_lightning, stun_spark, lightning_orb, ice_lance, frost_nova, ice_shard_burst, holy_light_pillar, heal_aura, levelup_burst, golden_buff_rings, shadow_slash, curse_vortex, poison_mist, rock_debris, portal_swirl, smoke_cloud, chest_sparkle |
| UI·HUD | **10호** `assetpack_ui_hud_free_sample.zip` (＋풀팩 v1 `dark_fantasy` 테마) | `ui/dark_fantasy/**` 69개 PNG — panel_large/medium/small, header_bar, primary/secondary/danger 버튼 4상태, hp/mp/xp 게이지 empty·fill, 슬롯 10종(희귀도·선택), 배지, 대화상자, 초상 프레임, 미니 아이콘 21종. 9-slice 마진은 팩 README 기준. |
| 도트 아이콘 | **2호** `assetpack_pixel_icons_free_sample.zip` (＋풀팩 v1) | `icons/*.png` 42종(64×64) — 룬 4종(fireball·lightning·sword·staremblem), 카테고리 3종(chip·balloon·gamepad), 유물 30여 종(runestone·sunstone·moonstone·emerald·sapphire·ruby·ankh·idol·sigil·urn·oraclebook·grimoire·chalice·crystal·gem·amulet·pocketwatch·goldmedal·wingboots·potion·key·scroll·map·compass·hourglass·star·crown·rune·sealedscroll·heart·trophy·shield·book·torch) |
| 효과음 SFX | **3호** `assetpack_sfx_free_sample.zip` (＋풀팩 v1) | `sfx/*.ogg` 42종 — swing·hit·crit·dash·guardbreak·shield·combo·swordclash·drawblade·thunderstrike·flamestorm·lightning·purifybell·charge·portalwarp·bossroar·bossslam·shockwave·levelup·enhancefail·challengecomplete·gem·chime·pageflip·click·error·winopen 등 |
| 배경음 BGM | **5호** `assetpack_bgm_amb_free_sample.zip` (＋풀팩 v1) | `bgm/{title,floor,boss,victory,gameover}.ogg` — duskkeep · dungeon · boss · victory · gameover 루프 (짧은 2마디 루프) |
| OG 이미지 | 위 스크린샷 합성 | `og-image.png` (1200×630, 헤드리스 Chromium 실제 타이틀 캡처) |

## 폰트
- 게임 화면은 **시스템 폰트**만 사용합니다(웹폰트 다운로드 없음): `Noto Serif KR / Noto Serif CJK KR / Nanum Myeongjo / Batang / Georgia`(제목), `Noto Sans KR / Noto Sans CJK KR / Malgun Gothic / Apple SD Gothic Neo / system-ui`(본문). Noto CJK 계열은 SIL Open Font License 1.1 입니다.

## 데이터 출처
- 순위·점수·AI별 언급(matrix)·인용 출처(citations)·주간 이력(history)·질문(questions) 데이터: **GenRank.com API v2** (https://www.genrank.com/api/v2/docs.md).
- 현재 `data/genrank-snapshot.json` 은 **개발용 샘플 데이터**입니다(`sample: true`, 도메인은 RFC 2606 예약 `.example` TLD, 모든 수치·이름은 가상). 화면 곳곳에 `[샘플 데이터 · API 연결 전]` 이 표시됩니다.
- GenRank.com Data 이용 조건(Terms of Service §3): 출처 표기(`출처: GenRank.com`), 변형·재가중 데이터를 GenRank.com의 결론처럼 제시하지 않기, 브랜드 보증 암시 금지, 지수 전체 재배포 금지. 이 게임은 상위 5개 이름만 층으로 쓰고 전체 순위는 항상 GenRank.com 원문 링크로 보냅니다.
