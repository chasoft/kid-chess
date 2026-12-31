import type { Locale } from '#lib/i18n/types.js';

/** Something the bot can react to. Kept game-agnostic so new games can raise the same events. */
export type TalkEvent =
	| 'start'
	| 'careless'
	| 'inspired'
	| 'kidCapture'
	| 'botCapture'
	| 'kidStrong'
	| 'checkGiven'
	| 'checkReceived'
	| 'kidWinning'
	| 'botWins'
	| 'botLoses';

export const TALK_EVENTS: readonly TalkEvent[] = [
	'start',
	'careless',
	'inspired',
	'kidCapture',
	'botCapture',
	'kidStrong',
	'checkGiven',
	'checkReceived',
	'kidWinning',
	'botWins',
	'botLoses'
];

export interface Line {
	en: string;
	vi: string;
}

type Lines = readonly Line[];

const l = (en: string, vi: string): Line => ({ en, vi });

/** Lines any opponent can say. */
export const GENERIC_LINES: Record<TalkEvent, Lines> = {
	start: [
		l('Hi! Ready for a fun game?', 'Chào bạn! Làm một ván vui nha?'),
		l('Good luck! May the best plan win.', 'Chúc bạn may mắn nha!'),
		l('Let’s play! I brought my thinking cap.', 'Chơi thôi! Tui đội nón suy nghĩ rồi nè.'),
		l(
			'Hello, friend! Show me your best moves.',
			'Chào bạn hiền! Cho tui xem nước hay của bạn nha.'
		),
		l('A new game! This is going to be fun.', 'Ván mới nè! Chắc vui lắm đây.')
	],
	careless: [
		l('Oops, I was daydreaming a little!', 'Ối, tui đang mơ màng chút xíu!'),
		l('Hmm, was that the best I could do?', 'Hmmm, nước đó chắc chưa hay nhất rồi.'),
		l('My brain went for a little walk.', 'Não tui vừa đi dạo một vòng rồi.'),
		l('Did I just leave the door open?', 'Hình như tui vừa để cửa mở thì phải?'),
		l('Yawn… okay, I’m awake now!', 'Ngáp… rồi rồi, tui tỉnh rồi nè!')
	],
	inspired: [
		l('Ooh, I like this idea!', 'Ồ, tui thích ý tưởng này ghê!'),
		l('Aha! A little spark of genius!', 'Aha! Tui vừa lóe sáng một cái nè!'),
		l('Watch this one, I’m proud of it.', 'Coi nước này nè, tui khoái nó lắm.'),
		l('My best thinking today!', 'Bữa nay tui suy nghĩ dữ ghê!'),
		l('Ta-da! That felt clever.', 'Ta-da! Nước này thấy thông minh ghê.')
	],
	kidCapture: [
		l('Whoa, nice capture!', 'Ối, bạn ăn quân hay quá!'),
		l('You got me there! Well played.', 'Bạn bắt được tui rồi! Chơi hay ghê.'),
		l('Good eyes! I didn’t see that.', 'Mắt bạn tinh ghê! Tui không thấy nước đó.'),
		l('Ouch! My piece went on an adventure.', 'Ui da! Quân của tui đi phiêu lưu mất rồi.'),
		l('Great grab! You’re getting sharp.', 'Ăn gọn ghê! Bạn càng ngày càng bén nha.')
	],
	botCapture: [
		l('Nom nom! Thank you for that piece.', 'Măm măm! Cảm ơn bạn nha.'),
		l('I’ll take care of this one.', 'Quân này để tui giữ giùm nha.'),
		l('Hehe, a little present for me!', 'Hehe, có quà cho tui nè!'),
		l('Got it! Your turn to surprise me.', 'Tui lấy rồi nha! Tới lượt bạn làm tui bất ngờ đi.'),
		l('Ooh, I’ll keep this safe.', 'Ồ, tui cất kỹ quân này nha.')
	],
	kidStrong: [
		l('Wow, that was a strong move!', 'Wow, nước đó mạnh dữ!'),
		l('Excellent! You’re thinking like a champ.', 'Tuyệt vời! Bạn suy nghĩ như cao thủ luôn.'),
		l('Great move! I need to be careful now.', 'Nước hay ghê! Giờ tui phải cẩn thận rồi.'),
		l('Impressive! I didn’t expect that.', 'Ấn tượng ghê! Tui không ngờ luôn.'),
		l('Brilliant! Keep it up!', 'Xuất sắc! Cứ vậy mà chơi tiếp nha!')
	],
	checkGiven: [
		l('Check! Your king needs a plan.', 'Chiếu nè! Vua của bạn cần tính đường rồi.'),
		l('Knock knock! Check!', 'Cốc cốc! Chiếu nha!'),
		l('Careful, check!', 'Coi chừng nha, chiếu!'),
		l('Check! Let’s see your escape.', 'Chiếu! Coi bạn thoát kiểu gì nè.'),
		l('A little check to keep things exciting!', 'Chiếu một cái cho vui nè!')
	],
	checkReceived: [
		l('Whoa, check! Good one!', 'Ối, bị chiếu! Bạn hay ghê!'),
		l('Yikes, my king is in trouble!', 'Chết rồi, vua tui gặp rắc rối rồi!'),
		l('Nice check! Let me think…', 'Chiếu hay đó! Để tui nghĩ chút…'),
		l('You found me! Clever.', 'Bạn tìm ra tui rồi! Thông minh ghê.'),
		l('Check? Okay, time to be careful.', 'Bị chiếu hả? Rồi, giờ phải cẩn thận thôi.')
	],
	kidWinning: [
		l('You’re playing really well!', 'Bạn chơi hay dữ luôn!'),
		l('Wow, you’re ahead! Great job.', 'Wow, bạn đang dẫn trước! Giỏi ghê.'),
		l('I need a clever plan to catch up.', 'Tui cần một kế hay để đuổi theo bạn rồi.'),
		l('You’re on fire today!', 'Bữa nay bạn sung dữ nha!'),
		l('Amazing play! I’m learning from you.', 'Chơi tuyệt ghê! Tui học được từ bạn đó.')
	],
	botWins: [
		l('Good game! You made me think hard.', 'Ván hay quá! Bạn làm tui phải nghĩ dữ luôn.'),
		l('I won this time. Rematch?', 'Ván này tui thắng rồi. Đấu lại nha?'),
		l('Thanks for playing! That was close.', 'Cảm ơn bạn đã chơi! Ván sát nút ghê.'),
		l('Well played! Let’s try again soon.', 'Bạn chơi tốt lắm! Lát nữa chơi lại nha.'),
		l('GG! Every game makes you stronger.', 'GG! Ván nào cũng làm bạn giỏi hơn đó.')
	],
	botLoses: [
		l('You won! Congratulations!', 'Bạn thắng rồi! Chúc mừng nha!'),
		l('Great game! You really earned that.', 'Ván tuyệt vời! Bạn xứng đáng thắng luôn.'),
		l('Well played, champion!', 'Chơi hay lắm, nhà vô địch ơi!'),
		l('You got me! I’ll practise for next time.', 'Bạn thắng tui rồi! Lần sau tui luyện thêm nha.'),
		l('Bravo! That was a fantastic win.', 'Hoan hô! Chiến thắng tuyệt vời ghê.')
	]
};

/** Personality lines for some ladder opponents, keyed by level. */
export const PERSONALITY_LINES: Record<number, Partial<Record<TalkEvent, Lines>>> = {
	// Clever Fox: cheeky
	2: {
		start: [
			l('Hehe, ready to chase my tail?', 'Hehe, sẵn sàng đuổi theo đuôi tui chưa?'),
			l('Fox tricks loading… just kidding!', 'Cáo đang chuẩn bị mẹo… giỡn thôi!')
		],
		kidCapture: [l('Hey! That was my sneaky piece!', 'Ê! Đó là quân lén lút của tui mà!')],
		botCapture: [l('Sneaky fox strikes! Hehe.', 'Cáo lén ra tay rồi nè! Hehe.')],
		kidStrong: [
			l('Ooh, sneaky! I like your style.', 'Ồ, tinh ranh ghê! Tui khoái kiểu chơi của bạn.')
		],
		botLoses: [l('Outfoxed by you! Well played.', 'Bạn còn ranh hơn cả cáo nữa! Chơi hay ghê.')]
	},
	// Wise Owl: calm and wise
	3: {
		start: [
			l(
				'Welcome. Every move teaches us something.',
				'Chào bạn. Nước nào cũng dạy mình điều gì đó.'
			),
			l('Hoo hoo. Let’s think calmly together.', 'Hú hu. Mình cùng bình tĩnh suy nghĩ nha.')
		],
		careless: [l('Even owls blink sometimes.', 'Cú cũng có lúc chớp mắt mà.')],
		kidStrong: [
			l('A wise move. Patience pays off.', 'Một nước khôn ngoan. Kiên nhẫn sẽ được đền đáp.')
		],
		kidWinning: [
			l('Wisdom grows with every game. Well done.', 'Chơi nhiều thì càng khôn. Giỏi lắm.')
		],
		botLoses: [l('The student has taught the owl. Bravo.', 'Trò đã dạy lại cú rồi. Hoan hô.')]
	},
	// Dad Mode: warm, with dad jokes
	5: {
		start: [
			l(
				'Hi kiddo! Ba is ready. No pawn intended.',
				'Chào con! Ba sẵn sàng rồi nè. Ba nói thiệt đó!'
			),
			l('Let’s play! Ba promise to try my best.', 'Chơi thôi! Ba hứa sẽ cố hết sức nha.')
		],
		kidCapture: [
			l(
				'You took my piece? I’m a little board… of losing it!',
				'Con ăn quân của Ba hả? Ba tiếc muốn xỉu luôn!'
			)
		],
		botCapture: [
			l(
				'Ba got one! Don’t worry, it’s all in good fun.',
				'Ba ăn được một quân nè! Không sao, chơi vui là chính.'
			)
		],
		checkGiven: [
			l('Check! Ba-dum-tss. Sorry, Ba had to.', 'Chiếu nè! Ba đùa chút thôi, thông cảm nha.')
		],
		kidStrong: [l('Wow! Ba is so proud of you!', 'Wow! Ba tự hào về con ghê!')],
		botWins: [l('Good game! Ba loved playing with you.', 'Ván hay quá! Ba chơi với con vui lắm.')],
		botLoses: [l('You beat Ba! So proud of you, champ!', 'Con thắng Ba rồi! Ba tự hào về con lắm!')]
	},
	// Grandmaster: grand but friendly
	6: {
		start: [
			l(
				'Greetings! May this be a legendary game.',
				'Kính chào! Mong đây sẽ là một ván huyền thoại.'
			),
			l(
				'The Grandmaster welcomes a worthy challenger!',
				'Đại Kiện Tướng chào đón một đối thủ xứng tầm!'
			)
		],
		inspired: [l('A grand idea has arrived!', 'Một ý tưởng vĩ đại vừa xuất hiện!')],
		kidStrong: [
			l('A grandmaster move! Truly impressive.', 'Một nước tầm đại kiện tướng! Ấn tượng thật sự.')
		],
		kidWinning: [
			l(
				'Remarkable! A future champion is rising.',
				'Phi thường! Một nhà vô địch tương lai đang lên.'
			)
		],
		botLoses: [
			l(
				'The crown is yours today. Magnificently played!',
				'Hôm nay vương miện thuộc về bạn. Chơi tuyệt đẹp!'
			)
		]
	}
};

export function lineText(line: Line, locale: Locale): string {
	return locale === 'vi' ? line.vi : line.en;
}
