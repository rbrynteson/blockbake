import { pdf, png } from './images.js';
import { block, childPage, dashed, h, hosted, image, li, mention, oli, p, page, table, text, textBlock } from './notion.js';

const id = (n) => `5a3b1e5170000000000000000000000${n}`;

/** An invented community garden. Shows every supported block at least once. */
export const IDS = { home: id(1), plots: id(2), calendar: id(3), questions: id(4), draft: id(5), draftChild: id(6), volunteer: id(7) };
export const HEADING = 'aaaa0000000000000000000000000001';

export function samplePages() {
    return [
        page(
            IDS.home,
            'Maple Street Garden',
            [
                p('A shared vegetable garden run by neighbors. Everyone is welcome, with or without a green thumb.'),
                textBlock('callout', [text('Spring sign-up is open. ', { bold: true }), text('Plots go quickly, so '), text('reserve yours', { link: `/${IDS.plots}` }), text(' before March.')], {
                    icon: { type: 'emoji', emoji: '🌱' },
                    color: 'green_background',
                }),
                image('garden.png', 'Raised beds along the south fence'),
                h(1, 'Find your way'),
                childPage(IDS.plots, 'Plots & Fees'),
                childPage(IDS.calendar, 'Garden Calendar'),
                childPage(IDS.questions, 'Questions'),
                childPage(IDS.draft, 'Secret Budget Draft'),
                h(1, 'What to bring'),
                li('Gloves'),
                li([text('Water, especially in '), text('July', { italic: true })], { children: [li('At least one bottle each'), li('A refill tap is by the shed')] }),
                li('A hat'),
                block('divider'),
                p([text('Questions? Email '), text('hello@garden.example', { link: 'mailto:hello@garden.example' }), text('.')]),
            ],
            { emoji: '🍁' },
        ),
        page(
            IDS.plots,
            'Plots & Fees',
            [
                p('Fees cover water, tools and the compost delivery.'),
                h(2, 'Prices', { id: HEADING }),
                table([
                    ['Plot', 'Size', 'Yearly fee'],
                    ['Small', '4 × 4 ft', '$20'],
                    ['Large', '4 × 12 ft', [text('$45', { bold: true })]],
                ]),
                h(2, 'How to join'),
                oli('Pick a plot on the map', { list_start_index: 1, list_format: 'numbers' }),
                oli('Fill in the form by the gate'),
                oli([text('Come to the welcome day on '), mention('date', { start: '2027-03-06', end: null, time_zone: null }, '2027-03-06')]),
                h(2, 'Before your first day'),
                textBlock('to_do', 'Read the rules', { checked: true }),
                textBlock('to_do', 'Find your plot marker', { checked: false }),
                block('file', { ...hosted('rules.pdf'), name: 'Garden Rules & Map (2027).pdf', caption: [text('Please read before the welcome day')] }),
                textBlock('quote', 'The best time to plant a tomato is after the last frost.'),
            ],
            { emoji: '🥕' },
        ),
        page(
            IDS.calendar,
            'Garden Calendar',
            [
                p([text('Work days start at 9 a.m. See '), mention('page', { id: dashed(IDS.plots) }, 'Plots & Fees', `https://app.notion.com/p/${IDS.plots}`), text(' for prices.')]),
                table([
                    ['Date', 'Event'],
                    ['March 6', 'Welcome day'],
                    ['May 15', 'Planting day'],
                    ['October 9', 'Harvest supper'],
                ]),
            ],
            { emoji: '📅' },
        ),
        page(
            IDS.questions,
            'Questions',
            [
                textBlock('toggle', 'Can I bring my dog?', { children: [p('Yes, on a leash.')] }),
                h(2, 'What does a plot cost?', { is_toggleable: true, children: [p([text('See the '), text('price table', { link: `/${IDS.plots}#${HEADING}` }), text('.')])] }),
                h(3, 'Tap timer settings'),
                textBlock('code', 'zone 1: 06:00 <10 min>\nzone 2: 06:15 <10 min>', { language: 'plain text', caption: [text('Current watering times')] }),
                block('bookmark', { url: 'https://www.example.org/frost-dates', caption: [text('Local frost dates')] }),
                p([text('Colors: '), text('red', { color: 'red' }), text(', '), text('highlighted', { color: 'yellow_background' }), text(', '), text('underlined', { underline: true }), text(', '), text('crossed out', { strikethrough: true }), text(', '), text('code', { code: true }), text('.')]),
                childPage(IDS.volunteer, 'Volunteer'),
            ],
            { emoji: '❓', cover: hosted('cover.png') },
        ),
        page(IDS.volunteer, 'Volunteer', [p('Two hours a month keeps the paths clear and the compost turning.')], { emoji: '🤝' }),
        page(IDS.draft, 'Secret Budget Draft', [p('Not ready yet.'), childPage(IDS.draftChild, 'Secret Numbers')]),
        page(IDS.draftChild, 'Secret Numbers', [p('Really not ready.')]),
    ];
}

export function sampleFiles() {
    return {
        'rules.pdf': pdf('Maple Street Garden: rules and map'),
        'garden.png': png(1200, 675, [46, 92, 55], [214, 196, 120]),
        'cover.png': png(1500, 400, [120, 60, 40], [240, 200, 150]),
    };
}
