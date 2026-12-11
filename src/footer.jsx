import React from 'react';
import { createIntroGradient } from './utils/intro-gradient';
import './styles/intro-background.css';
import './styles/footer.css';
import { FaFacebook, FaGithub, FaGoodreads, FaInstagram, FaLinkedin, FaRss, FaSpotify, FaYoutube } from 'react-icons/fa6';
import { LuArrowUpRight } from 'react-icons/lu';

// import appleMusic from "./images/apple_music.svg"

export default class Footer extends React.Component {
    render() {
        const year = new Date().getFullYear();
        return (
            <footer className="site-footer intro-background" style={createIntroGradient('footer')}>
                <div className="intro-grain" aria-hidden="true" />
                <div id="footerContent">
                    <div className="footer-main">
                        <div className="footer-wordmark">
                            <span>Pranshu</span>
                            <span>Gupta</span>
                        </div>
                        <section className="footer-newsletter" aria-labelledby="footer-newsletter-heading">
                            <h2 className="footer-group-heading" id="footer-newsletter-heading">Newsletter</h2>
                            <p className="footer-newsletter-copy">
                                New writing and project notes, delivered occasionally.
                            </p>
                            <form
                                action="https://app.kit.com/forms/10316372/subscriptions"
                                method="post"
                                className="footer-newsletter-form"
                                data-sv-form="10316372"
                                data-uid="bf69a801e6"
                            >
                                <input type="hidden" name="referrer" value="https://pranshug.com/" />
                                <label htmlFor="footer-newsletter-email" className="footer-newsletter-label">
                                    Email address
                                </label>
                                <div className="footer-newsletter-controls">
                                    <input
                                        id="footer-newsletter-email"
                                        className="footer-newsletter-input"
                                        name="email_address"
                                        type="email"
                                        inputMode="email"
                                        autoComplete="email"
                                        placeholder="you@example.com"
                                        aria-describedby="footer-newsletter-privacy"
                                        required
                                    />
                                    <button className="footer-newsletter-button" type="submit">
                                        Subscribe
                                    </button>
                                </div>
                                <p className="footer-newsletter-privacy" id="footer-newsletter-privacy">
                                    Unsubscribe anytime. No spam.
                                </p>
                            </form>
                            <a
                                className="footer-newsletter-provider"
                                href="https://kit.com/features/forms"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Managed with Kit <LuArrowUpRight aria-hidden="true" />
                            </a>
                        </section>
                        <div className="footer-links">
                            <div className="footer-explore">
                                <h2 className="footer-group-heading" id="footer-explore-heading">Explore</h2>
                                <nav className="footer-nav" aria-labelledby="footer-explore-heading">
                                    <a href="/#publications" className="footer-nav-link">Research</a>
                                    <a href="/#blog" className="footer-nav-link">Blog</a>
                                    <a href="/#projects" className="footer-nav-link">Projects</a>
                                    <a href="/#artworks" className="footer-nav-link">Artworks</a>
                                </nav>
                            </div>
                            <div>
                                <h2 className="footer-group-heading" id="footer-socials-heading">Socials</h2>
                                <ul id="footerul" aria-labelledby="footer-socials-heading">
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://www.linkedin.com/in/pranshug258" title="LinkedIn">
                                            <FaLinkedin className="socialIcon" aria-hidden="true" />
                                            <span>LinkedIn</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://www.goodreads.com/prang" title="Goodreads">
                                            <FaGoodreads className="socialIcon" aria-hidden="true" />
                                            <span>Goodreads</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://www.instagram.com/pranshu.paints/" title="Instagram">
                                            <FaInstagram className="socialIcon" aria-hidden="true" />
                                            <span>Instagram</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://www.youtube.com/playlist?list=PLYYwWL0YAN2KHK81AcrbhLdeHZdgPjGS6" title="YouTube">
                                            <FaYoutube className="socialIcon" aria-hidden="true" />
                                            <span>YouTube</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://open.spotify.com/user/pranshugupta?si=a2369fa3eaf24985" title="Spotify">
                                            <FaSpotify className="socialIcon" aria-hidden="true" />
                                            <span>Spotify</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://github.com/Pranshu258" title="GitHub">
                                            <FaGithub className="socialIcon" aria-hidden="true" />
                                            <span>GitHub</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a target="_blank" rel="noopener noreferrer" className="footerTrigger" href="https://www.facebook.com/pranshug258" title="Facebook">
                                            <FaFacebook className="socialIcon" aria-hidden="true" />
                                            <span>Facebook</span>
                                        </a>
                                    </li>
                                    <li>
                                        <a href="/rss.xml" className="footerTrigger" title="RSS Feed">
                                            <FaRss className="socialIcon" aria-hidden="true" />
                                            <span>RSS Feed</span>
                                        </a>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                    <div className="footer-bottom">
                        <small className="montserrat footer-copyright">© {year} Pranshu Gupta</small>
                    </div>
                </div>
            </footer>
        );
    }
}
