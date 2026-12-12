/*!
 * @spacemoonx/wabot v0.2.2-beta.7
 * (c) 2026 znan. All rights reserved.
 * Licensed under Apache-2.0
 *
 * Unauthorized copying, modification, or distribution of this file,
 * via any medium, is strictly prohibited. Proprietary and confidential.
 * Built: 2026-12-12T01:35:55.552Z
 */
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const fluent_ffmpeg_1 = __importDefault(require("fluent-ffmpeg"));
const node_webpmux_1 = require("node-webpmux");
const path_1 = __importDefault(require("path"));
const sharp_1 = __importDefault(require("sharp"));
const function_1 = __importDefault(require("./function"));
exports.default = new class Exif {
    constructor() {
        this.imageToWebp = async (buffer) => {
            return await (0, sharp_1.default)(buffer).resize(512, 512, {
                fit: 'contain',
                background: {
                    r: 0,
                    g: 0,
                    b: 0,
                    alpha: 0
                }
            }).webp({
                quality: 100,
                effort: 6
            }).toBuffer();
        };
        this.videoToWebp = async (buffer, duration = 10) => {
            const temp = 'tmp/' + function_1.default.uuid();
            const input = path_1.default.join(temp, 'input.mp4');
            const output = path_1.default.join(temp, 'output.webp');
            try {
                const buff = Buffer.isBuffer(buffer) ? buffer : (typeof buffer === 'string' && fs_1.default.existsSync(buffer) ? fs_1.default.readFileSync(buffer) : Buffer.from(buffer));
                await fs_1.default.promises.mkdir(temp, { recursive: true });
                await fs_1.default.promises.writeFile(input, buff);
                const maxDuration = duration > 0 && duration <= 10 ? duration : 10;
                await new Promise((resolve, reject) => {
                    (0, fluent_ffmpeg_1.default)(input)
                        .outputOptions([
                        '-vcodec', 'libwebp',
                        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:-1:-1:color=0x00000000,setsar=1',
                        '-pix_fmt', 'yuva420p',
                        '-loop', '0',
                        '-t', String(maxDuration),
                        '-preset', 'default',
                        '-an',
                        '-vsync', '0',
                        '-quality', '50'
                    ])
                        .format('webp')
                        .on('end', resolve)
                        .on('error', reject)
                        .save(output);
                });
                if (!fs_1.default.existsSync(output) || fs_1.default.statSync(output).size === 0)
                    throw new Error('FFmpeg failed to create a WebP file.');
                return await fs_1.default.promises.readFile(output);
            }
            finally {
                await fs_1.default.promises.rm(temp, { recursive: true, force: true }).catch(() => { });
            }
        };
        this.createExif = (options = {}, extra = {}) => {
            const metadata = {
                'sticker-pack-id': function_1.default.uuid(),
                'sticker-pack-name': options.packname,
                'sticker-pack-publisher': options.author,
                emojis: options.categories || [''],
                ...(extra.lock
                    ? {
                        'is-from-sticker-maker': 0,
                        'is-avatar-sticker': 1,
                        'is-avatar-country-sticker': 1,
                        'is-avatar-instant-sticker': 1,
                        'sticker-maker-source-type': 4,
                        'is-avatar-social-sticker': 1,
                        'is-from-user-created-pack': 1,
                        'is-text-sticker': 1
                    } : extra.premium ? { premium: 1 } : {}),
                'is-ai-sticker': +!!extra.meta
            };
            const header = Buffer.from([73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 65, 87, 7, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
            const data = Buffer.from(JSON.stringify(metadata), 'utf8');
            const exif = Buffer.concat([header, data]);
            exif.writeUIntLE(data.length, 14, 4);
            return exif;
        };
        this.writeExif = async (buffer, options = {}, extra = {}) => {
            let output;
            try {
                await fs_1.default.promises.mkdir('tmp', { recursive: true });
                output = path_1.default.resolve('tmp', `${function_1.default.uuid()}.webp`);
                const image = new node_webpmux_1.Image();
                await image.load(buffer);
                if (options.packname || options.author) {
                    image.exif = this.createExif(options, extra);
                }
                await image.save(output);
                return output;
            }
            catch (error) {
                console.error(error);
                if (output) {
                    await fs_1.default.promises.unlink(output).catch(() => { });
                }
                return null;
            }
        };
        this.writeExifImg = async (media, options = {}, extra = {}) => {
            try {
                const webp = await this.imageToWebp(media);
                return await this.writeExif(webp, options, extra);
            }
            catch (error) {
                console.error(error);
                return null;
            }
        };
        this.writeExifVid = async (media, options = {}, extra = {}) => {
            try {
                const duration = options?.duration ? Number(options.duration) : 10;
                const webp = await this.videoToWebp(media, duration);
                return await this.writeExif(webp, options, extra);
            }
            catch (error) {
                console.error(error);
                return null;
            }
        };
        this.writeExifWebp = async (media, options = {}, extra = {}) => {
            const webp = Buffer.isBuffer(media) ? media : (typeof media === 'string' && fs_1.default.existsSync(media) ? fs_1.default.readFileSync(media) : Buffer.from(media));
            const out = await this.writeExif(webp, options, extra);
            if (!out)
                return webp;
            try {
                const result = fs_1.default.readFileSync(out);
                fs_1.default.unlinkSync(out);
                return result;
            }
            catch (error) {
                console.error(error);
                try {
                    fs_1.default.unlinkSync(out);
                }
                catch { }
                return webp;
            }
        };
    }
};
