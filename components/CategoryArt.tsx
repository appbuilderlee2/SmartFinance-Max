import { readText } from '../utils/storage';
import { Icon, isEmojiImageIcon } from './Icon';

// Each miniature has a silhouette, a light detail and an optional ink cutout.
const designs: [string, string, string, string, string?][] = [
  ['入油|加油|fuel|petrol','#ff9455','M4 27V7Q4 4 7 4H17Q20 4 20 7V27H23V29H1V27Z','M7 8H17V14H7Z M20 16Q23 16 23 19V23C23 28 29 28 29 23V11L24 6L22 8L26 12V23Q26 25 25 23V19Q25 13 20 13Z','M12 17Q19 25 12 25Q5 25 12 17'],
  ['定期支出|固定支出','#ab98ff','M3 9Q3 6 6 6H26Q29 6 29 9V25Q29 28 26 28H6Q3 28 3 25Z','M8 3H11V10H8ZM21 3H24V10H21ZM3 11H29V14H3Z','M21 19A6 6 0 1 0 21 24L19 22A3.5 3.5 0 1 1 19 20L17 22H23V16Z'],
  ['帳單|賬單|bills','#ff89ae','M6 3H26V29L21 26L16 29L11 26L6 29Z','M10 7H22V10H10Z','M10 14H22V16H10ZM10 19H18V21H10Z'],
  ['餐飲|飲食|food','#ffb849','M3 13C3 0 29 0 29 13ZM3 22H29Q28 28 23 28H9Q4 28 3 22','M2 15H30V18H23L18 22L13 18H2Z','M10 9h3v2h-3ZM15 6h3v2h-3ZM20 9h3v2h-3Z'],
  ['醫療|醫藥','#ff7186','M3 10Q3 7 6 7H26Q29 7 29 10V25Q29 28 26 28H6Q3 28 3 25Z','M10 7V3H22V7H19V5H13V7ZM14 11H18V15H22V19H18V23H14V19H10V15H14Z'],
  ['house bill|住宿|屋租|房租','#ff997f','M4 14L16 5L28 14V28H4Z','M1 14L16 2L31 14L29 17L16 7L3 17Z','M12 28V17H20V28Z'],
  ['electricity bill|電費','#ffd450','M17 2H26L18 13H28L10 31L14 19H5Z','M17 2H26L18 13H14Z'],
  ['個人|personal','#dd96ff','M3 28Q3 17 16 17Q29 17 29 28Z','M23 9A7 7 0 1 1 9 9A7 7 0 1 1 23 9'],
  ['internet bill|上網費|網費','#6dacff','M1 10Q16 -3 31 10L28 14Q16 4 4 14ZM6 17Q16 8 26 17L23 21Q16 15 9 21Z','M11 24Q16 19 21 24L16 30Z'],
  ['車保養維修|汽車維修|車保養','#6ad5c3','M29 8A9 9 0 0 1 18 20L9 29A4 4 0 0 1 3 23L13 14A9 9 0 0 1 24 3L18 9L23 14Z','M9 25A2 2 0 1 1 5 25A2 2 0 1 1 9 25'],
  ['water bill|水費','#52caff','M16 2C15 6 5 14 5 20A11 11 0 0 0 27 20C27 14 17 6 16 2','M9 18Q8 26 16 27V24Q12 24 12 18Z'],
  ['gas|煤氣|煤氣費|燃氣費','#ff7953','M15 1C20 11 4 10 5 21Q6 30 16 30C30 30 30 16 24 10Q24 15 20 16Q24 7 15 1','M16 15C16 20 10 21 11 26Q12 30 16 30C24 29 21 21 16 15'],
  ['泊車|停車費|parking','#729eff','M8 3H24Q29 3 29 8V24Q29 29 24 29H8Q3 29 3 24V8Q3 3 8 3','M10 25V7H18A6.5 6.5 0 0 1 18 20H14V25Z','M14 11H18A2.5 2.5 0 0 1 18 16H14Z'],
  ['交通|公共交通','#68c6ff','M4 8Q4 3 10 3H22Q28 3 28 8V26H25V29H21V26H11V29H7V26H4Z','M7 20H11V23H7ZM21 20H25V23H21ZM12 5H20V7H12Z','M7 9H25V17H7Z'],
  ['購物|shopping','#f68bc4','M5 10H27L29 29H3Z','M9 13V9A7 7 0 0 1 23 9V13H20V9A4 4 0 0 0 12 9V13Z'],
  ['娛樂|entertainment','#ac90ff','M3 14H29V28H3ZM2 7L28 2L29 9L3 14Z','M6 6L10 5L14 12L10 13ZM17 4L21 3L25 10L21 11ZM13 17L21 21L13 25Z'],
  ['私教|游泳|游泳教練','#55d9ff','M1 21Q5 17 10 21T20 21T31 21V25Q26 21 21 25T11 25T1 25ZM4 17L14 10L10 7L5 10L3 7L10 2L22 11L15 18Z','M30 12A4.5 4.5 0 1 1 21 12A4.5 4.5 0 1 1 30 12M2 27Q6 24 11 27T21 27T30 27V30Q26 27 21 30T11 30T2 30Z'],
  ['利息收入|利息|interest','#ffce55','M30 16A14 14 0 1 1 2 16A14 14 0 1 1 30 16','M5 13Q9 1 21 6L20 8Q11 5 7 14Z','M9 22L21 9L23 11L11 24ZM14 12A2.6 2.6 0 1 1 8.8 12A2.6 2.6 0 1 1 14 12M23 21A2.6 2.6 0 1 1 17.8 21A2.6 2.6 0 1 1 23 21'],
  ['工作|薪金|工資|salary','#62dfaf','M2 11Q2 8 5 8H27Q30 8 30 11V25Q30 28 27 28H5Q2 28 2 25Z','M10 8V3H22V8H19V6H13V8Z','M2 15L14 17V15H18V17L30 15V18L18 20V22H14V20L2 18Z'],
  ['其他|other','#acbad7','M3 7Q3 5 5 5H13L16 9H27Q29 9 29 11V27H3Z','M1 13H31L29 27H3Z','M8 18H12V22H8ZM14 18H18V22H14ZM20 18H24V22H20Z'],
  ['triathlon|三項鐵人','#ff985b','M5 2H14L20 13L14 17ZM20 2H28L21 14L17 9Z','M26 21A10 10 0 1 1 6 21A10 10 0 1 1 26 21','M16 14L18 19L23 19L19 22L20 27L16 24L12 27L13 22L9 19L14 19Z'],
  ['uber eat|uber eats|ubereats|外賣配送','#73e08c','M2 12H30V27H2ZM2 10L7 4H25L30 10Z','M14 4H18L19 10H13ZM21 21L24 17L27 21H25V25H23V21Z','M5 15H16V18H5ZM5 20H13V22H5Z'],
];

export function CategoryArt({
  label, icon, original = readText('smartfinance_category_style') === 'original', size = 20, className,
}: {label:string; icon:string; original?:boolean; size?:number; className?:string}) {
  const key = /\btriathlon\b/i.test(label) ? 'triathlon' : label.trim().toLowerCase().replace(/\s+/g,' ');
  const match = !original && !isEmojiImageIcon(icon) && designs.find(([names]) =>
    names.split('|').includes(key));
  if (!match) return <Icon name={icon} size={size} className={className}/>;
  const [, tint, main, light, shade] = match;
  return <svg className="sf-category-art" aria-hidden="true" viewBox="0 0 48 48">
    <rect width="48" height="48" rx="15" fill="#10192e"/>
    <rect width="48" height="48" rx="15" fill={tint} opacity=".19"/>
    <rect x=".6" y=".6" width="46.8" height="46.8" rx="14.4" fill="none" stroke={tint} strokeOpacity=".4"/>
    <g transform="translate(8 8)">
      <path fill={tint} d={main}/>
      <path fill="#fff" d={light}/>
      {shade && <path fill="#17233c" d={shade}/>}
    </g>
  </svg>;
}
