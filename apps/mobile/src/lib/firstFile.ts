/**
 * Has to run before anything opens a file or a database.
 *
 * Expo makes its file helper the first time something asks for it (`AppContext.fileSystem`, a Swift
 * `lazy var`), and two threads asking first at once crash the app on iOS. Opening the reader's own
 * database and the Bible together at launch did just that, about one launch in seven. Asking once
 * here, on the one thread JavaScript has, means it's already made when they do.
 */
import { Paths } from 'expo-file-system';

Paths.info(Paths.document.uri);
