import React from 'react';
import { Link as ScrollLink } from 'react-scroll';
import { FaArrowRight } from 'react-icons/fa6';

import './styles/fonts.css';
import './styles/body.css';
import './styles/intro-background.css';
import './styles/about.css';

import portrait from './images/me-optimized.jpg';

export default class About extends React.Component {
    copyRef = React.createRef();
    portraitRef = React.createRef();

    componentDidMount() {
        const syncPortraitHeight = () => {
            this.portraitRef.current.style.setProperty(
                '--intro-portrait-height',
                `${this.copyRef.current.getBoundingClientRect().height}px`
            );
        };
        syncPortraitHeight();
        this.copyObserver = new ResizeObserver(syncPortraitHeight);
        this.copyObserver.observe(this.copyRef.current);
    }

    componentWillUnmount() {
        this.copyObserver.disconnect();
    }

    render() {
        return (
            <section className="intro-hero intro-background" id="about" aria-labelledby="intro-title">
                <div className="intro-grain" aria-hidden="true" />
                <div className="intro-hero-content">
                    <img
                        className="intro-portrait"
                        ref={this.portraitRef}
                        src={portrait}
                        alt="Portrait of Pranshu Gupta"
                        width="600"
                        height="800"
                        decoding="async"
                    />
                    <div className="intro-copy" ref={this.copyRef}>
                        <h1 className="intro-title montserrat big" id="intro-title"><b>Pranshu Gupta</b></h1>
                        <div className="intro-bio">
                            <p>
                                I am an MSCS graduate from Georgia Tech and currently a Member of Technical Staff at Microsoft AI. I work on large language model inference and fine-tuning, making models faster and more efficient to run. Before Microsoft, I was involved in research with the SocWeb Lab at Georgia Tech, where we tried to understand social dynamics and wellbeing of people from social media data.
                            </p>
                            <p>
                                My interests include computer vision, computer graphics, distributed systems, and AI-powered applications. I love building software, learning more about computer science, and painting with watercolors.
                            </p>
                            <p className="intro-role">
                                <b>Member of Technical Staff</b> at Microsoft AI, August 2025 - Present
                            </p>
                        </div>
                    </div>
                </div>
                <div className="intro-hero-footer">
                    <ScrollLink
                        className="intro-explore"
                        href="#publications"
                        aria-label="Scroll to research"
                        to="publications"
                        smooth={true}
                        offset={0}
                        duration={500}
                    >
                        <FaArrowRight aria-hidden="true" />
                    </ScrollLink>
                </div>
            </section>
        );
    }
}
