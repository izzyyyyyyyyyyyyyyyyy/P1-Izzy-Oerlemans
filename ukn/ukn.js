const vert = `
precision highp float;
attribute vec3 aPosition;
void main() {
  vec4 p = vec4(aPosition, 1.0);
  p.xy = p.xy * 2.0 - 1.0;   // rect(0,0,w,h) arrives in 0..1 -> clip space
  gl_Position = p;
}
`;

const frag = `
precision highp float;

uniform vec2 iResolution;
uniform float iTime;

vec3 hash32(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yzz) * p3.zyx);
}

mat2 rot(float angle) {
    return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
}

#define LAYERS 16.0

void main() {
    vec2 fragCoord = gl_FragCoord.xy;
    vec2 w = iResolution.xy;
    vec2 f2xyG = fragCoord / w - vec2(0.5);

    vec2 o = f2xyG * 2.0;
    float e = length(o);
    float k = o.y + o.x;

    // aspect ratio correction
    f2xyG.y /= w.x / w.y;
    f2xyG *= 2.0;

    vec3 f3TotalCol = vec3(0.0);

    for (float i = 0.0; i < LAYERS; ++i) {
        vec2 f2xy = f2xyG;

        // random offset
        f2xy = f2xy * rot(i * 2.0) + vec2(0.03, 0.04) * i;

        // starfield style zoomer
        float fDuration = LAYERS;
        float fTick = mod(iTime * 0.5 + i, fDuration);
        float fDistance = (fDuration - fTick) * 0.25;
        float fVisualSize = 1.0 / fDistance;
        f2xy /= fVisualSize;

        float fLumaFactor = 0.5 / (fDistance * fDistance);

        // fade in bubbles
        float fFadeIn = smoothstep(0.0, 1.5, fTick);
        fLumaFactor *= fFadeIn;

        float allscale = 1.0;
        f2xy *= allscale;
        vec2 f2Id = floor(f2xy + allscale);
        f2xy = fract(f2xy);
        f2xy = f2xy * 2.0 - 1.0;

        // random noise
        vec3 f3Noise = 2.0 * hash32(f2Id * 0.5 / allscale + i * 0.01) - 1.0;
        vec2 f2Offset = f3Noise.xy * 0.8;
        f2xy += f2Offset;

        vec2 f2ScaleLimit = vec2(1.0) - abs(f2Offset);
        float fMaxScale = min(f2ScaleLimit.x, f2ScaleLimit.y);
        float fScale = mix(0.2, fMaxScale, f3Noise.z * 0.5 + 0.5);
        f2xy /= fScale;

        // bubble shape
        float l = length(f2xy);
        float r = fract(abs(f3Noise.x) * 9.7) * 0.8 + 0.2;

        float ring = pow(max(1.0 - abs(l - r + e * 0.2), 0.0), 25.0) * 0.2;
        float filled = smoothstep(r, r - e * 0.2, l);
        float fSignal = clamp(ring + filled, 0.0, 1.0);

        // bubble color
        float colorMix = fract((i / LAYERS) + f3Noise.y);
        vec3 baseColor = mix(
            vec3(0.6, 0.46, 0.4),
            vec3(0.25, 0.15, 0.3) + vec3(0.0, k, k) * 0.25,
            colorMix
        );

        f3TotalCol += fSignal * pow(baseColor, vec3(3.0)) * fLumaFactor;
    }

    gl_FragColor = vec4(sqrt(f3TotalCol) * 2.0, 1.0);
}
`;

let rainbow = 0;
let game_state = 0;
let bg, bubbleShader;
let buttons = []
let sounds = ["shot", "reload", "gun-ready", "menu-music", "beep", "cam-click", "door-close", "door-open", "flush", "open-cams", "cam-open-impact"
    , "bad-apple", "boxRunOut", "box-beep", "windup-sound", "techy-low", "fansound", "block", "squeek", "jumpscare1", "jumpscare2", "scare"
    ,"heater"
]
let loadedSounds = []
let images = ["Dylan", "Dylan-van-Marcus", "Mo", "cat", "barra", "mo-light", "ice-cream", "Dylano", "Dihlano", "pocky", "toad", "rico", "Izzy", "jumper-cat", "Kyo", "potentie", "callum", "thomas", "uncle-wang", "meno", "mo-light-shh", "broken-laptop", "barry", "gruncle", "clubstep", "ice-cream", "office", "gun", "gun-icon",
    "camera-frame1", "camera-frame2", "camera-frame3", "camera-frame4", "camera-frame5", "camera-frame6", "camera-frame7", "map", "kyo-attack", "office-vent", "windMeter1", "windMeter2", "windMeter3", "windMeter4", "windMeter5", "windMeter6", "windMeter7", "windMeter8", "windMeter9", "windMeter10", "windMeter11", "windMeter12", "windMeter13", "windMeter14", "windMeter15", "windMeter16", "windMeter17", "windMeter18", "windMeter19", "windMeter20"
    , "cam0", "cam1", "cam2", "cam3", "cam4", "dylan-cams", "dylanMark-cams", "cat-office", "izzy-jump","barraGame","barraGame2"
]
let loadedImages = []
let aiLevels = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
let pointValue = 0;
let charDescriptions = [
    "Dylan - once he disappears from the cam right next to your left door, close it. the heater will make him move slower",
    "Dylan Van Markus - same as Dylan but the right door. the heater does not affect him.",
    "mo - you'll hear him tweak, when you hear him his face will be in one of your doorways. close the door to make him leave",
    "cat - he'll be on your desk with his happiness slowly going down, click him to squeeze him and make him happier",
    "the barra will randomly swim across your screen, there is no stopping this",
    "mo light - he's streaming clash in cam 1, watch it to keep his watch-bar up. if it hits zero u lose",
    "icecream - if you hear it in your right ear close the right door and the other way around. if he gets in he will jumpscare you",
    "Dylano - he will appear in your office at random points in the night asking you where his glaceon plushie is, find it in the camera's and click it to get him to go away",
    "Dihlano - he is invisible in your office, and you can only see him in your vent radar. If he's at your vent entrance close it",
    "Pocky's - dylano will show up in your right door, buy pockys in the shop and click him to feed him and make him go away.",
    "plush toad - he'll randomly fly at your camera, punch him back to prevent your screen from being covered",
    "Rico - you'll hear his car coming closer and closer, once its loudest your front vent needs to be closed to make him leave, otherwise he'll jumpscare you",
    "Izzy - wind the box in cam 0",
    "Jumpercat - the video will randomly start playing on your laptop in the office draining your oxygen, shoot it",
    "Kyo - he'll randomly drop from your top vent, shoot him quickly before he jumpscares you",
    "the 'potential' gang -  their vibecoding will cause random glitches in the camera, making it hard to see",
    "Callum - you'll get notifications on the laptop where he asks if he can join the group, decline them before he KILLS you",
    "he will appear in your office, which means you need to go appreciate the gravity in a random cam. if you dont watch the gravity enough he'll jumpscare you",
    "uncle Wang - catch the fish with 'c' when his minigame appears",
    "Meno - he'll appear in a random camera, taking up your power to play beat saber. shock him to get rid of him",
    "Rico BFDI - he's sitting in the office if he is angry and awake you need to shock him.",
    "Dylano's kapotte laptop - the camera's on your laptop can randomly bluescreen",
    "Barry - his stream will randomly appear on ur laptop, dislike it to make him go away",
    "gruncle - if you see his face in your vent, close it",
    "frieg monster - stalemate will get louder as he gets closer, you can see him in your vent radar. turn on the heater once he gets too close"
]
let leftDoor = {
    state: 0,
    height: 114,
    height2: 195
}
let rightDoor = {
    state: 0,
    height: 116,
    height2: 195
}
let vent = {
    state: 0,
    height: 0
}
let gunActive = false
let gunBoxColor = 150
let cameras = {
    cam: 0,
    state: 0,
    animationTimer: 0
}
let kyo = {
    aiLevel: aiLevels[17],
    state: 0,
    killTimer: 100,
    height: -50,
    width: 130,
    appearTimer: 0
}
let izzy = {
    aiLevel: 0,
    timer: 5000,
    timerBenchmark: 0,
    windState: 0,
    killTimer: 500
}

let dylan = {
    aiLevel: 0,
    moveTimer: 5000,
    state: 0,
    killTimer: 300,
    doorTimer: 40,
    cam: 0,
    chance: 0
}

let dylanMark = {
    aiLevel: 0,
    moveTimer: 5000,
    state: 0,
    killTimer: 300,
    doorTimer: 40,
    cam: 0,
    chance: 0
}

let cat = {
    aiLevel: 0,
    happiness: 100,
}

let barra = {
    aiLevel: 0,
    direction: 1,
    timer: 6000,
    isSwimming: false,
    speed: 10,
    randomY: 0,
    X: 0,
    chance: 0
}

let heater = 0
let jumpscare = 100;
let currentJump = 0;
let usage = 0;
let time = 0;

function setup() {
    createCanvas(1280, 720);
    bg = createGraphics(width, height, WEBGL);
    bg.pixelDensity(1);
    bg.noStroke();
    bubbleShader = bg.createShader(vert, frag);
    for (let i = 0; i < 66; i++) {
        let button = createButton("+")
        button.size(60, 20)
        buttons.push(button)
    }
    loadedSounds[4].setVolume(1)
    loadedSounds[9].setVolume(0.5)
    loadedSounds[11].setVolume(0)
    loadedSounds[12].setVolume(0.5)
    loadedSounds[16].setVolume(0.3)
    loadedSounds[22].setVolume(0)
    buttons[65].hide()
}

function preload() {
    for (let i = 0; i < 70; i++) {
        let img = loadImage(images[i] + ".png")
        loadedImages.push(img)
    }
    for (let i = 0; i < 23; i++) {
        let sound = loadSound(sounds[i] + ".mp3")
        loadedSounds.push(sound)
    }
}

function draw() {
    background(0, 100, 0);
    kyo.aiLevel = aiLevels[14]
    izzy.aiLevel = aiLevels[12]
    dylan.aiLevel = aiLevels[0]
    dylanMark.aiLevel = aiLevels[1]
    cat.aiLevel = aiLevels[3]
    barra.aiLevel = aiLevels[4]
    //button settings
    buttons[50].size(200, 100)
    buttons[50].position(900, 20)
    buttons[50].style("font-size", "50px")
    buttons[50].html("set all 0")
    buttons[50].mousePressed(setAll0)
    buttons[51].size(200, 100)
    buttons[51].position(900, 130)
    buttons[51].style("font-size", "45px")
    buttons[51].html("set all 20")
    buttons[51].mousePressed(setAll20)
    buttons[52].size(170, 80)
    buttons[52].position(1110, 20)
    buttons[52].style("font-size", "40px")
    buttons[52].html("og gang")
    buttons[52].mousePressed(ogGang)
    buttons[53].size(170, 80)
    buttons[53].position(1110, 110)
    buttons[53].style("font-size", "40px")
    buttons[53].html("ng gang")
    buttons[53].mousePressed(ngGang)
    buttons[54].size(170, 80)
    buttons[54].position(1110, 200)
    buttons[54].style("font-size", "37px")
    buttons[54].html("distracted")
    buttons[54].mousePressed(distracted)
    buttons[55].size(170, 80)
    buttons[55].position(1110, 290)
    buttons[55].style("font-size", "35px")
    buttons[55].html("reaction speed")
    buttons[55].mousePressed(reaction)
    buttons[56].size(170, 80)
    buttons[56].position(1110, 380)
    buttons[56].style("font-size", "35px")
    buttons[56].html("good luck")
    buttons[56].mousePressed(setAll20)
    buttons[57].size(200, 100)
    buttons[57].position(900, 240)
    buttons[57].style("font-size", "45px")
    buttons[57].html("+1 to all")
    buttons[57].mousePressed(add1All)
    buttons[58].size(200, 100)
    buttons[58].position(900, 350)
    buttons[58].style("font-size", "45px")
    buttons[58].html("-1 to all")
    buttons[58].mousePressed(minus1All)
    buttons[59].html("GO!")
    buttons[59].size(390, 100)
    buttons[59].position(880, 610)
    buttons[59].style("font-size", "70px")
    buttons[59].style('font-family', 'Tiny5 Duo')
    buttons[59].style('background-color', 'lime')
    buttons[59].style('color', 'white');
    buttons[59].style('outline', 'none');
    buttons[59].mousePressed(enterGame)
    buttons[60].position(870, 320)
    buttons[60].html("CAM0")
    buttons[60].size(100, 40)
    buttons[60].style("font-size", "25px")
    buttons[60].mousePressed(cam0)
    buttons[61].position(1070, 370)
    buttons[61].html("CAM1")
    buttons[61].size(100, 40)
    buttons[61].style("font-size", "25px")
    buttons[61].mousePressed(cam1)
    buttons[62].position(900, 580)
    buttons[62].html("CAM2")
    buttons[62].size(100, 40)
    buttons[62].style("font-size", "25px")
    buttons[62].mousePressed(cam2)
    buttons[63].position(1150, 580)
    buttons[63].html("CAM3")
    buttons[63].size(100, 40)
    buttons[63].style("font-size", "25px")
    buttons[63].mousePressed(cam3)
    buttons[64].position(1000, 480)
    buttons[64].html("CAM4")
    buttons[64].size(100, 40)
    buttons[64].style("font-size", "25px")
    buttons[64].mousePressed(cam4)
    buttons[65].html("WIND BOX")
    buttons[65].position(700, 550)
    buttons[65].size(150, 100)
    buttons[65].style("font-size", "30px")
    buttons[65].style('font-family', 'Tiny5 Duo')
    if (cameras.state == 2) {
        buttons[60].show()
        buttons[61].show()
        buttons[62].show()
        buttons[63].show()
        buttons[64].show()
    } else {
        buttons[60].hide()
        buttons[61].hide()
        buttons[62].hide()
        buttons[63].hide()
        buttons[64].hide()
    }
    //cat
    if (cat.happiness <= 0) {
        currentJump = 4
        game_state = 3
    }
    if (cat.happiness > 100) {
        cat.happiness = 100
    }
    if (game_state == 3) {
        for (let i = 0; i < 66; i++) {
            buttons[i].hide()
        }
        image(loadedImages[26], 0, 0, 1280, 720)
        jumpscare--
        if (currentJump == 4) {
            if (!loadedSounds[19].isPlaying()) {
                loadedSounds[19].play()
            }
            image(loadedImages[66], 0, 0, 1280, 720)
        }
        if (currentJump == 0) {
            if (!loadedSounds[20].isPlaying()) {
                loadedSounds[20].play()
            }
            image(loadedImages[64], 0, 0, 1280, 720)
        }
        if (currentJump == 1) {
            if (!loadedSounds[20].isPlaying()) {
                loadedSounds[20].play()
            }
            image(loadedImages[65], 0, 0, 1280, 720)
        }
        if (currentJump == 12) {
            if (!loadedSounds[20].isPlaying()) {
                loadedSounds[20].play()
            }
            image(loadedImages[67], 0, 0, 1280, 720)
        }
        if (currentJump == 14) {
            if (!loadedSounds[19].isPlaying()) {
                loadedSounds[19].play()
            }
            image(loadedImages[14], 0, 0, 1280, 720)
        }
        if (jumpscare <= 0) {
            loadedSounds[19].stop()
            loadedSounds[20].stop()
            game_state = 0
            cameras.state = 0
        }
    }
    pointValue = aiLevels.reduce((sum, value) => sum + value, 0);
    if (game_state == 0) {
        if (!loadedSounds[3].isPlaying()) {
            loadedSounds[3].play()
        }
        buttons[50].show()
        buttons[51].show()
        buttons[52].show()
        buttons[53].show()
        buttons[54].show()
        buttons[55].show()
        buttons[56].show()
        buttons[57].show()
        buttons[58].show()
        buttons[59].show()
        bg.shader(bubbleShader);
        bubbleShader.setUniform('iResolution', [bg.width, bg.height]);
        bubbleShader.setUniform('iTime', millis() / 1000.0);
        bg.rect(0, 0, bg.width, bg.height);
        image(bg, 0, 0, width, height);
        rainbow++
        colorMode(RGB)
        fill(0, 0)
        strokeWeight(4)
        stroke(255)
        fill(255)
        textSize(60)
        textFont('aharoni')
        colorMode(HSB)
        drawingContext.shadowBlur = 30
        drawingContext.shadowColor = color(rainbow, 100, 100)
        if (rainbow > 360) {
            rainbow = 0
        }
        stroke(rainbow, 50, 100)
        text("ULTIMATE KYO NIGHT", 10, 65)
        textAlign(CENTER)
        textSize(70)
        text(pointValue * 100, 1180, 550)
        textAlign(LEFT)
        textSize(40)
        text("POINT\nVALUE", 870, 520)
        colorMode(RGB)
        stroke(0)
        drawingContext.shadowBlur = 0
        for (let i = 0; i < 5; i++) {
            for (let j = 0; j < 5; j++) {
                rect(10 + j * 170, 80 + i * 130, 160, 115)
                image(loadedImages[i * 5 + j], 10 + j * 170, 80 + i * 130, 160, 115)
                fill(255)
                strokeWeight(3)
                textSize(30)
                textAlign(CENTER)
                fill(255)
                text(aiLevels[i * 5 + j], 150 + j * 170, 105 + i * 130)
                buttons[i * 5 + j].show()
                buttons[25 + (i * 5 + j)].show()
                buttons[i * 5 + j].position(115 + j * 170, 160 + i * 130)
                buttons[i * 5 + j + 25].html("-")
                buttons[i * 5 + j + 25].position(115 + j * 170, 180 + i * 130)
                if (aiLevels[i * 5 + j] == 0) {
                    strokeWeight(0)
                    fill(0, 70)
                    rect(10 + j * 170, 80 + i * 130, 160, 115)
                } else if (aiLevels[i * 5 + j] == 20) {
                    strokeWeight(0)
                    fill(255, 0, 0, 40)
                    rect(10 + j * 170, 80 + i * 130, 160, 115)
                }
                strokeWeight(5)
                textAlign(LEFT)
            }
        }
        for (let i = 0; i < 25; i++) {
            buttons[i].mousePressed(() => aiUp(i))
        }

        for (let i = 25; i < 50; i++) {
            buttons[i].mousePressed(() => aiDown(i))
        }
        for (let i = 0; i < 5; i++) {
            for (let j = 0; j < 5; j++) {
                if (mouseX >= 10 + j * 170 && mouseX <= 180 + j * 170 && mouseY >= 80 + i * 130 && mouseY <= 210 + i * 130) {
                    strokeWeight(3)
                    stroke(0)
                    fill(255)
                    rect(180 + j * 170, 80 + i * 130, 200, 150)
                    textSize(17)
                    text(charDescriptions[i * 5 + j], 190 + j * 170, 90 + i * 130, 200, 140)
                    if (mouseX <= 690) {
                        buttons[i * 5 + j + 1].hide()
                        buttons[25 + (i * 5 + j + 1)].hide()
                    } else {
                        buttons[50].hide()
                        buttons[51].hide()
                        buttons[57].hide()
                        buttons[58].hide()
                        buttons[59].hide()
                    }

                }
            }
        }
    }

    if (game_state == 1) {
        background(200)
        if (!loadedSounds[22].isPlaying()) {
            loadedSounds[22].play()
        }
        //dylan
        if (dylan.aiLevel > 0) {
            if (dylan.state == 0) {
                if (heater == true) {
                    dylan.moveTimer = dylan.moveTimer - 0.7
                } else if (heater == false) {
                    dylan.moveTimer--
                }
            } else if (dylan.state == 1) {
                if (leftDoor.state == 0) {
                    dylan.killTimer--
                } else if (leftDoor.state == 2 || leftDoor.state == 1 || leftDoor.state == 3) {
                    dylan.doorTimer--
                }
            }
            if (dylan.moveTimer <= 0) {
                dylan.chance = round(random(1, 21))
                if (dylan.chance <= dylan.aiLevel) {
                    dylan.moveTimer = round(random(500, 600))
                    dylan.cam++
                } else {
                    dylan.moveTimer = round(random(500, 600))
                }
            }
            if (dylan.cam > 2) {
                dylan.state = 1
            }
            if (dylan.killTimer <= 0) {
                game_state = 3
                currentJump = 0
            }
            if (dylan.doorTimer <= 0) {
                loadedSounds[17].play()
                dylan.cam = 0
                dylan.state = 0
                dylan.killTimer = 300
                dylan.doorTimer = 40
                dylan.moveTimer = round(random(500, 600))
            }
        }
        //dylan van markus
        if (dylanMark.aiLevel > 0) {
            if (dylanMark.state == 0) {
                dylanMark.moveTimer--
            } else if (dylanMark.state == 1) {
                if (rightDoor.state == 0) {
                    dylanMark.killTimer--
                } else if (rightDoor.state == 2 || rightDoor.state == 1 || rightDoor.state == 3) {
                    dylanMark.doorTimer--
                }
            }
            if (dylanMark.moveTimer <= 0) {
                dylanMark.chance = round(random(1, 21))
                if (dylanMark.chance <= dylanMark.aiLevel) {
                    dylanMark.moveTimer = round(random(300, 600))
                    if (dylanMark.cam == 0) {
                        dylanMark.cam = 1
                    } else if (dylanMark.cam == 1) {
                        dylanMark.cam = 3
                    } else if (dylanMark.cam == 3) {
                        dylanMark.state = 1
                    }
                } else {
                    dylanMark.moveTimer = round(random(300, 600))
                }
            }
            if (dylanMark.killTimer <= 0) {
                game_state = 3
                currentJump = 1
            }
            if (dylanMark.doorTimer <= 0) {
                loadedSounds[17].play()
                dylanMark.cam = 0
                dylanMark.state = 0
                dylanMark.killTimer = 300
                dylanMark.doorTimer = 40
                dylanMark.moveTimer = round(random(300, 600))
            }
        }
        //cat
        if (cat.aiLevel > 0) {
            if (frameCount % (600 / cat.aiLevel) === 0) {
                cat.happiness = cat.happiness - round(random(1, 3))
            }
        }
        if (izzy.aiLevel > 0) {
            if (!loadedSounds[11].isPlaying()) {
                loadedSounds[11].play()
            }
        }
        if (!loadedSounds[16].isPlaying()) {
            loadedSounds[16].play()
        }
        loadedSounds[3].stop()
        for (let i = 0; i < 60; i++) {
            buttons[i].hide()
        }
        image(loadedImages[26], 0, 0, 1280, 720)
        fill(255)
        strokeWeight(0)
        fill(100)
        quad(32, 197, 145, 112, 144, leftDoor.height, 34, leftDoor.height2)
        if (leftDoor.state == 1) {
            leftDoor.height = leftDoor.height + 100
            leftDoor.height2 = leftDoor.height2 + 100
        }
        if (leftDoor.height >= 563) {
            leftDoor.height = 563
        }
        if (leftDoor.height2 >= 690 && leftDoor.state == 1) {
            leftDoor.height2 = 690
            leftDoor.state = 2
        }
        if (leftDoor.state == 3) {
            leftDoor.height = leftDoor.height - 100
            leftDoor.height2 = leftDoor.height2 - 100
        }
        if (leftDoor.height <= 114) {
            leftDoor.height = 114
        }
        if (leftDoor.height2 <= 195 && leftDoor.state == 3) {
            leftDoor.height2 = 195
            leftDoor.state = 0
        }

        quad(1140, 119, 1246, 195, 1246, rightDoor.height2, 1140, rightDoor.height)
        if (rightDoor.state == 1) {
            rightDoor.height = rightDoor.height + 100
            rightDoor.height2 = rightDoor.height2 + 100
        }
        if (rightDoor.height >= 563) {
            rightDoor.height = 563
        }
        if (rightDoor.height2 >= 690 && rightDoor.state == 1) {
            rightDoor.height2 = 690
            rightDoor.state = 2
        }
        if (rightDoor.state == 3) {
            rightDoor.height = rightDoor.height - 100
            rightDoor.height2 = rightDoor.height2 - 100
        }
        if (rightDoor.height <= 114) {
            rightDoor.height = 114
        }
        if (rightDoor.height2 <= 195 && rightDoor.state == 3) {
            rightDoor.height2 = 195
            rightDoor.state = 0
        }

        rect(284, 80, 215, vent.height)
        if (vent.state == 1) {
            vent.height = vent.height + 60
        }
        if (vent.height >= 122 && vent.state == 1) {
            vent.height = 122
            vent.state = 2
        }
        if (vent.state == 3) {
            vent.height = vent.height - 60
        }
        if (vent.height <= 0 && vent.state == 3) {
            vent.height = 0
            vent.state = 0
        }

        //gun
        if (mouseX >= 1060 && mouseX <= 1260 && mouseY >= 440 && mouseY <= 640) {
            gunBoxColor = 100
        } else {
            gunBoxColor = 150
        }
        fill(gunBoxColor, 200)
        stroke(gunBoxColor - 50, 200)
        strokeWeight(5)
        square(1060, 440, 200)
        image(loadedImages[28], 1080, 470, 150, 150)
        if (gunActive == true) {
            image(loadedImages[27], 0, 350, 600, 400)
        }

        //kyo
        if (kyo.aiLevel > 0) {
            if (kyo.state == 1 || kyo.state == 2) {
                imageMode(CENTER)
                image(loadedImages[37], 930, kyo.height, kyo.width, 400)
            }
            if (kyo.state == 0) {
                kyo.killTimer = 150
                kyo.height = -50
                kyo.width = 130
                kyo.appearTimer = kyo.appearTimer + round(random(1, 3))
                if (kyo.appearTimer >= 4500) {
                    kyo.appearTimer = round(1.5 ** kyo.aiLevel)
                    kyo.state = 1
                }
            }
            if (kyo.state == 1) {
                if (!loadedSounds[21].isPlaying()) {
                    loadedSounds[21].play()
                }
                kyo.height = kyo.height + 70
                kyo.width = kyo.width + 40
                if (kyo.height >= 400) {
                    kyo.height = 400
                    kyo.state = 2
                    kyo.width = 300
                }
            }
            if (kyo.state == 2) {
                kyo.killTimer--
                if (kyo.killTimer <= 0) {
                    game_state = 3
                    kyo.state = 0
                    currentJump = 14
                }
            }
        }
        imageMode(CORNER)
        image(loadedImages[38], 855, 0, 150, 140)
        text(mouseX, mouseX, mouseY)
        text(mouseY, mouseX, mouseY + 40)
        if (cameras.state !== 2) {
            image(loadedImages[cameras.cam + 59], 317, 332, 71, 70)
            if (dylanMark.aiLevel > 0 && dylanMark.state == 0) {
                if (cameras.cam == dylanMark.cam) {
                    image(loadedImages[65], 317, 332, 48.8, 70)
                }
            }
            if (dylan.aiLevel > 0 && dylan.state == 0) {
                if (cameras.cam == dylan.cam) {
                    image(loadedImages[64], 339.1875, 332, 48.8, 70)
                }
            }
        }
        //camera's
        if (cameras.state == 1 && cameras.animationTimer < 7) {
            cameras.animationTimer++
            image(loadedImages[29 + cameras.animationTimer], 0, 0)
            if (cameras.animationTimer == 6) {
                cameras.state = 2
                cameras.animationTimer = 7
            }
        }
        if (cameras.state == 3 && cameras.animationTimer > -1) {
            cameras.animationTimer--
            image(loadedImages[29 + cameras.animationTimer], 0, 0)
            if (cameras.animationTimer == 0) {
                cameras.state = 0
            }
        }
        if (cameras.state == 2) {
            fill(0)
            noStroke()
            rect(0, 0, 1280, 720)
            image(loadedImages[cameras.cam + 59], 0, 0, 1280, 720)
            if (izzy.aiLevel > 0) {
                if (cameras.cam == 0) {
                    if (izzy.timer > 0) {
                        image(loadedImages[izzy.windState + 38], 720, 430, 100, 100)
                        buttons[65].show()
                    }
                } else {
                    buttons[65].hide()
                }
            }
            //dylan
            if (dylan.aiLevel > 0 && dylan.state == 0) {
                if (cameras.cam == dylan.cam) {
                    image(loadedImages[64], 400, 0, 880, 720)
                }
            }
            //dylan van markus
            if (dylanMark.aiLevel > 0 && dylanMark.state == 0) {
                if (cameras.cam == dylanMark.cam) {
                    image(loadedImages[65], 0, 0, 880, 720)
                }
            }
            image(loadedImages[36], 850, 250, 400, 400)
            drawStatic(8000)
            fill(120)
            rect(0, 0, 20, 720)
            rect(20, 0, 1280, 20)
            rect(1260, 20, 20, 700)
            rect(20, 700, 1240, 20)
            if (heater == false) {
                stroke(200)
                strokeWeight(5)
                fill(20, 150)
                rect(30, 640, 300, 50)
                fill(0)
                noStroke()
                text("HEATER: ", 40, 680)
                fill(255, 0, 0)
                rect(210, 645, 110, 40)
            } else {
                stroke(200)
                strokeWeight(5)
                fill(20, 150)
                rect(30, 640, 300, 50)
                fill(0)
                noStroke()
                text("HEATER: ", 40, 680)
                fill(0, 255, 0)
                rect(210, 645, 110, 40)
            }

        }
        //izzy
        if (izzy.aiLevel > 0) {
            if (buttons[65].elt.matches(':active')) {
                izzy.timer = izzy.timer + 5 * (izzy.timerBenchmark / 1000)
                if (!loadedSounds[14].isPlaying()) {
                    loadedSounds[14].play()
                }
            } else {
                izzy.timer--
            }
            if (izzy.timer <= -200) {
                izzy.killTimer--
                izzy.timer = -100000000
            }
            if (izzy.timer <= izzy.timer / 20 && izzy.timer > 0) {
                izzy.windState = 0
            } else if (izzy.timer > izzy.timerBenchmark / 20 && izzy.timer <= izzy.timerBenchmark / 20 * 2) {
                izzy.windState = 1
            } else if (izzy.timer > izzy.timerBenchmark * 2 / 20 && izzy.timer <= izzy.timerBenchmark / 20 * 3) {
                izzy.windState = 2
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 3 && izzy.timer <= izzy.timerBenchmark / 20 * 4) {
                izzy.windState = 3
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 4 && izzy.timer <= izzy.timerBenchmark / 20 * 5) {
                izzy.windState = 4
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 5 && izzy.timer <= izzy.timerBenchmark / 20 * 6) {
                izzy.windState = 5
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 6 && izzy.timer <= izzy.timerBenchmark / 20 * 7) {
                izzy.windState = 6
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 7 && izzy.timer <= izzy.timerBenchmark / 20 * 8) {
                izzy.windState = 7
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 8 && izzy.timer <= izzy.timerBenchmark / 20 * 9) {
                izzy.windState = 8
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 9 && izzy.timer <= izzy.timerBenchmark / 20 * 10) {
                izzy.windState = 9
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 10 && izzy.timer <= izzy.timerBenchmark / 20 * 11) {
                izzy.windState = 10
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 11 && izzy.timer <= izzy.timerBenchmark / 20 * 12) {
                izzy.windState = 11
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 12 && izzy.timer <= izzy.timerBenchmark / 20 * 13) {
                izzy.windState = 12
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 13 && izzy.timer <= izzy.timerBenchmark / 20 * 14) {
                izzy.windState = 13
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 14 && izzy.timer <= izzy.timerBenchmark / 20 * 15) {
                izzy.windState = 14
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 15 && izzy.timer <= izzy.timerBenchmark / 20 * 16) {
                izzy.windState = 15
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 16 && izzy.timer <= izzy.timerBenchmark / 20 * 17) {
                izzy.windState = 16
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 17 && izzy.timer <= izzy.timerBenchmark / 20 * 18) {
                izzy.windState = 17
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 18 && izzy.timer <= izzy.timerBenchmark / 20 * 19) {
                izzy.windState = 18
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 19 && izzy.timer <= izzy.timerBenchmark / 20 * 19.5) {
                izzy.windState = 19
            } else if (izzy.timer > izzy.timerBenchmark / 20 * 19.5) {
                izzy.windState = 20
            }
            if (izzy.timer >= izzy.timerBenchmark) {
                izzy.timer = izzy.timerBenchmark
            }
            if (izzy.killTimer < 500) {
                loadedSounds[11].setVolume(0)
                if (!loadedSounds[12].isPlaying()) {
                    loadedSounds[12].play()
                }
            }
            if (izzy.killTimer <= 0) {
                game_state = 3
                currentJump = 12
            }
        }
        if (cat.aiLevel > 0 && cameras.state == 0) {
            imageMode(CENTER)
            image(loadedImages[66], 250, 640, 500, 400)
            imageMode(CORNER)
            fill("turqoise")
            noStroke()
            text("happiness " + cat.happiness, 250, 660)
        }
        fill(255)
        stroke(0)
        textSize(40)

        text("Usage:", 1000, 690)
        noFill()
        stroke(0)
        rect(1125, 650, 150, 60)
        strokeWeight(1)
        stroke(255)
        if (usage >= 1) {
            fill(0, 255, 0)
            rect(1126, 651, 30, 58)
        }
        if (usage >= 2) {
            fill(0, 200, 0)
            rect(1156, 651, 30, 58)
        }
        if (usage >= 3) {
            fill(200, 200, 0)
            rect(1186, 651, 30, 58)
        }
        if (usage >= 4) {
            fill(255, 100, 0)
            rect(1216, 651, 30, 58)
        }
        if (usage >= 5) {
            fill(255, 0, 0)
            rect(1246, 651, 30, 58)
        }

        if (barra.aiLevel > 0) {
            if (barra.isSwimming == false) {
                barra.timer--
            }
            imageMode(CENTER)
            if (barra.timer <= 0) {
                barra.direction = round(random(1,2))
                barra.randomY = round(random(0,720))
                barra.chance = round(random(1,21))
                if (barra.direction == 1) {
                    barra.X = -400
                }
                if (barra.direction == 2) {
                    barra.X = 1620
                }
                barra.timer = 1000
                if (barra.chance <= barra.aiLevel) {
                    barra.isSwimming = true
                }
            }
            if (barra.isSwimming == true) {
                if (barra.direction == 1) {
                    barra.X = barra.X + (10 / (barra.aiLevel / 2))
                    tint(400,10 * barra.aiLevel + 10)
                    image(loadedImages[69],barra.X,barra.randomY,1000,800)
                    tint(360,360)
                    if (barra.X >= 1720) {
                        barra.isSwimming = false
                    }
                }
                if (barra.direction == 2) {
                    barra.X = barra.X - (10 / (barra.aiLevel / 2))
                    tint(400,10 * barra.aiLevel + 10)
                    image(loadedImages[68],barra.X,barra.randomY,1000,800)
                    tint(360,360)
                    if (barra.X <= -500) {
                        barra.isSwimming = false
                    }
                }
            }
        }
        imageMode(CORNER)
    }

    if (game_state == 2) {
        background(0)
        textSize(100)
        fill("red")
        text("game over", 100, 100)
    }
    if (game_state == 1 && cameras.cam == 0 && izzy.aiLevel > 0 && cameras.state == 2) {
        buttons[65].show()
    } else {
        buttons[65].hide()
    }
}

function keyPressed() {
    if (game_state == 1) {
        if (keyCode === 65) {
            if (leftDoor.state == 0) {
                usage++
                leftDoor.state = 1
                loadedSounds[6].play()
            } else if (leftDoor.state == 2) {
                usage--
                leftDoor.state = 3
                loadedSounds[6].play()
            }
        }
        if (keyCode === 68) {
            if (rightDoor.state == 0) {
                usage++
                rightDoor.state = 1
                loadedSounds[6].play()
            } else if (rightDoor.state == 2) {
                usage--
                rightDoor.state = 3
                loadedSounds[6].play()
            }
        }
        if (keyCode === 87) {
            if (vent.state == 0) {
                usage++
                vent.state = 1
                loadedSounds[6].play()
            } else if (vent.state == 2) {
                usage--
                vent.state = 3
                loadedSounds[6].play()
            }
        }
        if (keyCode === 83) {
            if (cameras.state == 0) {
                usage++
                cameras.animationTimer = 0
                cameras.state = 1
                loadedSounds[9].play()
                loadedSounds[10].play()
                if (cameras.cam == 0) {
                    loadedSounds[11].setVolume(0.05)
                }
            }
            if (cameras.state == 2) {
                usage--
                cameras.animationTimer = 6
                cameras.state = 3
                loadedSounds[10].play()
                loadedSounds[11].setVolume(0)
            }
        }
        if (keyCode === 32) {
            loadedSounds[5].play()
            if (heater == false) {
                loadedSounds[22].setVolume(1)
                usage++
                heater = true
            } else if (heater == true) {
                loadedSounds[22].setVolume(0)
                usage--
                heater = false
            }
        }
    }
}

function mousePressed() {
    userStartAudio()
    if (mouseButton === LEFT) {
        if (game_state == 1) {
            if (gunActive == true && cameras.state !== 2) {
                loadedSounds[0].play()
                gunActive = false
                if (mouseX >= 930 - kyo.width / 2 && mouseX <= 930 + kyo.width / 2 && mouseY >= kyo.height - 200 && mouseY <= kyo.height + 200) {
                    if (kyo.state == 1 || kyo.state == 2) {
                        kyo.state = 0
                    }
                }
            }
            if (mouseX >= 1060 && mouseX <= 1260 && mouseY >= 440 && mouseY <= 640) {
                if (cameras.state !== 2) {
                    if (gunActive == true) {
                        gunActive = false
                        loadedSounds[1].play()
                    }
                    if (gunActive == false) {
                        gunActive = true
                        loadedSounds[2].play()
                    }
                }
            }
            if (gunActive !== true && cameras.state !== 2) {
                if (mouseX >= 90 && mouseX <= 420 && mouseY >= 260 && mouseY <= 720) {
                    cat.happiness = cat.happiness + 5
                    loadedSounds[18].play()
                }
            }
        }
    }
}

function aiUp(i) {
    if (aiLevels[i] < 20) {
        aiLevels[i]++
    }
    loadedSounds[5].play()
}

function aiDown(i) {
    if (aiLevels[i - 25] > 0) {
        aiLevels[i - 25]--
    }
    loadedSounds[5].play()
}

function add1All() {
    for (let i = 0; i < 25; i++) {
        if (aiLevels[i] < 20) {
            aiLevels[i]++
        }
    }
    loadedSounds[5].play()
}

function minus1All() {
    for (let i = 0; i < 25; i++) {
        if (aiLevels[i] > 0) {
            aiLevels[i]--
        }
    }
    loadedSounds[5].play()
}

function setAll0() {
    aiLevels = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    loadedSounds[4].play()
}

function setAll20() {
    aiLevels = [20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20]
    loadedSounds[4].play()
}

function ogGang() {
    aiLevels = [0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 0, 19, 0, 0, 0, 0, 5, 0, 0, 20, 0, 0]
    loadedSounds[4].play()
}

function ngGang() {
    aiLevels = [15, 0, 15, 0, 0, 0, 0, 20, 0, 0, 0, 10, 20, 0, 20, 0, 1, 0, 0, 15, 0, 0, 20, 0, 0]
    loadedSounds[4].play()
}

function distracted() {
    aiLevels = [10, 10, 0, 0, 20, 0, 20, 0, 0, 0, 20, 0, 0, 0, 0, 20, 0, 20, 20, 0, 0, 20, 20, 0, 0]
    loadedSounds[4].play()
}

function reaction() {
    aiLevels = [0, 0, 12, 0, 0, 0, 4, 18, 0, 0, 20, 10, 0, 20, 20, 0, 3, 5, 0, 0, 0, 0, 20, 0, 0]
    loadedSounds[4].play()
}
function enterGame() {
    game_state = 1
    loadedSounds[4].play()
    kyo.appearTimer = round(1.5 ** kyo.aiLevel)
    izzy.timer = 3500 - 100 * izzy.aiLevel
    izzy.timerBenchmark = 3500 - 100 * izzy.aiLevel
    dylan.moveTimer = round(random(500, 600))
    dylanMark.moveTimer = round(random(300, 600))
    cat.happiness = 100
    jumpscare = 200
    dylan.state = 0
    dylan.killTimer = 300
    dylan.doorTimer = 40
    dylan.cam = 0
    dylan.chance = 0
    dylanMark.state = 0
    dylanMark.killTimer = 300
    dylanMark.doorTimer = 40
    dylanMark.cam = 0
    dylanMark.chance = 0
    izzy.windState = 0
    izzy.killTimer = 500
    kyo.state = 0
    kyo.killTimer = 150
    kyo.height = -50
    kyo.width = 130
    usage = 0
    gunActive = false
    rightDoor.state = 0
    leftDoor.state = 0
    vent.state = 0
    barra.timer = 1000
    loadedSounds[11].setVolume(0)
}

function drawStatic(amount) {
    noStroke();
    for (let i = 0; i < amount; i++) {
        fill(random(255), random(60, 140));
        rect(random(width), random(height), 2, 2);
    }
}

function cam0() {
    cameras.cam = 0
    loadedSounds[11].setVolume(0.05)
}

function cam1() {
    cameras.cam = 1
    loadedSounds[11].setVolume(0)
}

function cam2() {
    cameras.cam = 2
    loadedSounds[11].setVolume(0)
}

function cam3() {
    cameras.cam = 3
    loadedSounds[11].setVolume(0)
}

function cam4() {
    cameras.cam = 4
    loadedSounds[11].setVolume(0)
}