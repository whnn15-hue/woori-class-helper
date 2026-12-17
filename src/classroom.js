// 바닥의 x·y와 가구 높이 z를 같은 카메라로 투영한다.
// 책상 선택과 학생 이름은 키보드와 화면 읽기 프로그램이 쓸 수 있도록 DOM에 둔다.
class ClassroomView {
  constructor(width, depth, degrees, teacher) {
    this.width = width;
    this.depth = depth;
    this.teacher = teacher;
    const turn = degrees * Math.PI / 180;
    this.sin = Math.sin(turn);
    this.cos = Math.cos(turn);
    this.distance = Math.max(width * 1.85, depth * 2.7);
    this.eyeX = width / 2 + this.distance * .731 * this.sin;
    this.offsetX = this.offsetY = 0;
    const corners = [];
    for (const x of [-8, width + 8]) {
      corners.push(this.project(x, 0, 138), this.project(x, depth, -18));
      corners.push(this.project(x, 0), this.project(x, depth * .87, 104));
    }
    const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
    this.offsetX = 6 - Math.min(...xs);
    this.offsetY = 6 - Math.min(...ys);
    this.viewWidth = Math.ceil(Math.max(...xs) + this.offsetX + 6);
    this.viewHeight = Math.ceil(Math.max(...ys) + this.offsetY + 6);
  }

  project(x, y, z = 0) {
    x -= this.width / 2;
    y -= this.depth / 2;
    const across = x * this.cos - y * this.sin;
    const away = x * this.sin + y * this.cos;
    // 43° 위에서 교실 중앙을 바라보는 원근 카메라.
    const scale = this.distance / (this.distance - away * .731 - z * .682);
    return {
      x: this.offsetX + across * scale,
      y: this.offsetY + (away * .682 - z * .731) * scale,
      scale
    };
  }

  polygon(points, fill, edge) {
    const g = this.ctx;
    g.beginPath();
    for (const point of points) {
      const p = this.project(...point);
      g.lineTo(p.x, p.y);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (edge) {
      g.strokeStyle = edge;
      g.stroke();
    }
  }

  plane(x, y, z, w, d, color, edge) {
    this.polygon([[x,y,z], [x+w,y,z], [x+w,y+d,z], [x,y+d,z]], color, edge);
  }

  wall(x, y, z, w, h, color, edge) {
    this.polygon([[x,y,z], [x+w,y,z], [x+w,y,z+h], [x,y,z+h]], color, edge);
  }

  side(x, y, z, d, h, color) {
    this.polygon([[x,y,z], [x,y+d,z], [x,y+d,z+h], [x,y,z+h]], color);
  }

  block(x, y, z, w, d, h, top, front, side) {
    if (this.eyeX < x) this.side(x, y, z, d, h, side);
    if (this.eyeX > x + w) this.side(x + w, y, z, d, h, side);
    this.wall(x, y + d, z, w, h, front);
    this.plane(x, y, z + h, w, d, top);
  }

  plant(x, y) {
    this.plane(x-13, y-13, 0, 37, 35, '#7a633335');
    this.block(x-13, y-13, 0, 26, 26, 20, '#a85334', '#d37952', '#ac5936');
    this.block(x-16, y-16, 20, 32, 32, 6, '#ffbd84', '#ef9a68', '#ae693f');
    this.plane(x-13, y-13, 26, 26, 26, '#704a3b');
    const g = this.ctx, root = this.project(x, y, 26);
    for (const [dx, dy, h, color] of [[-4,-6,72,'#69a557'], [-20,0,58,'#4d8d5d'],
      [18,-2,64,'#458e5d'], [-11,7,56,'#89bc59'], [22,6,49,'#73b555']]) {
      const tip = this.project(x+dx, y+dy, h), radius = 7 * tip.scale;
      g.beginPath();
      g.moveTo(root.x, root.y);
      g.bezierCurveTo(root.x, tip.y, tip.x-radius, tip.y, tip.x, tip.y);
      g.bezierCurveTo(tip.x+radius, tip.y, tip.x, root.y, root.x, root.y);
      g.fillStyle = color;
      g.fill();
    }
  }

  drawRoom() {
    const {width:w, depth:d, ctx:g} = this;
    this.block(-6, -6, -17, w+12, d+12, 14, '#e3b58b', '#ba8158', '#956849');
    this.block(-5, -5, -4, w+10, d+10, 4, '#f2c389', '#ffe1aa', '#c38a56');
    const planks = ['#f5dbb5', '#f9e1bf', '#f7dbb2', '#f6d9b2', '#f9dfb7'];
    for (let y = 0, row = 0; y < d; y += 44, row++) {
      for (let x = row % 2 ? -98 : 0, col = 0; x < w; x += 196, col++) {
        const start = Math.max(0, x);
        this.plane(start, y, 0, Math.min(w, x + 196) - start, Math.min(44, d - y),
          planks[(row + col * 2) % planks.length], '#e9c89d');
      }
    }
    this.plane(0, 0, 0, w, 23, '#8e66472b');
    // 정면 벽의 창문과 유리창을 통해 들어오는 빛.
    this.block(-6, -6, 0, w+12, 12, 130, '#fcf1cc', '#d9eee5', '#8ab7af');
    this.wall(0, 6, 0, w, 31, '#a7d4c6');
    this.block(0, 6, 0, w, 5, 9, '#eaf1d2', '#86b4a7', '#77988f');
    const windowWidth = w * .19;
    for (const x of [w * .047, w * .763]) {
      this.block(x, 7, 40, windowWidth, 6, 72, '#fffef5', '#fffcec', '#88b4ad');
      const sky = g.createLinearGradient(0, this.project(x, 14, 108).y, 0, this.project(x, 14, 43).y);
      sky.addColorStop(0, '#84ceef');
      sky.addColorStop(1, '#e1f5ee');
      this.wall(x+5, 14, 45, windowWidth-10, 62, sky);
      this.polygon([[x+5,14,45],[x+5,14,57],[x+windowWidth*.25,14,66],[x+windowWidth*.5,14,54],
        [x+windowWidth*.72,14,63],[x+windowWidth-5,14,49],[x+windowWidth-5,14,45]], '#9bd4aa');
      this.wall(x+windowWidth/2-2, 15, 44, 4, 65, '#fffdfa');
      this.wall(x+5, 15, 87, windowWidth-10, 3, '#fffdfa');
      this.block(x-4, 7, 37, windowWidth+8, 16, 5, '#fff6df', '#b39873', '#977651');
      this.polygon([[x,12,0],[x+windowWidth,12,0],[x+windowWidth+40,Math.min(d-10,168),0],
        [x+40,Math.min(d-10,168),0]], '#fff7d759');
    }

    const boardX = w * .29, boardWidth = w * .42;
    this.block(boardX, 7, 23, boardWidth, 8, 91, '#f5c484', '#ba855b', '#986444');
    this.wall(boardX+6, 16, 29, boardWidth-12, 79, '#226459', '#764c32');
    this.block(boardX-2, 8, 22, boardWidth+4, 16, 5, '#eec08b', '#ad764d', '#95603a');
    this.block(boardX+boardWidth-52, 17, 27, 18, 4, 3, '#fffde6', '#e8eee2', '#b4c0ae');
    const label = this.project(w/2, 17, 69);
    g.save();
    g.translate(label.x,label.y);
    g.rotate(this.sin * .68);
    g.fillStyle = '#fffceb';
    g.font = '800 24px "Noto Sans KR", "Malgun Gothic", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(this.teacher ? '교실 뒤' : '칠 판', 0, 0);
    g.restore();

    // 양옆 벽을 낮게 잘라 가장자리 책상까지 보이게 한다.
    for (const x of [-6, w-4]) {
      this.block(x, 0, 0, 10, d * .87, 38, '#fdf3ce', '#7ca89b', '#a6cfbe');
      this.block(x, 0, 38, 10, d * .42, 64, '#fffae2', '#9ebcb0', '#c0ded3');
      this.block(x, 0, 102, 10, d * .42, 4, '#fffcde', '#d2af77', '#e6c897');
    }
    if (w > 650) {
      this.plant(41, 36);
      this.plant(w - 41, 36);
    }
    if (this.teacher) {
      this.block(w*.4, d-30, 1, w*.2, 26, 13, '#6a4934', '#a1724e', '#775538');
      const podium = this.project(w/2, d-17, 15);
      g.save();
      g.translate(podium.x,podium.y);
      g.rotate(this.sin * .68);
      g.font = '800 16px "Noto Sans KR", "Malgun Gothic", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff8df';
      g.fillText('교 탁', 0, 0);
      g.restore();
    }
  }

  drawDesk({x, y, pinned, selected}) {
    // 의자와 책상의 네 다리, 상판 아래 서랍 및 색이 다른 모서리.
    this.plane(x-47, y-25, 0, 105, 69, '#885f3423');
    this.plane(x-45, y+1, 0, 98, 42, '#92602d1f');
    this.block(x-27,y-33,8,54,31,8,'#83cbc2','#3c8d88','#397770');
    this.block(x-28,y-34,12,56,6,22,'#ace1cb','#5bada6','#3c857b');
    for (const dx of [-44, 39]) {
      this.block(x+dx,y-2,0,5,37,3,'#6e7c82','#556576','#536871');
      this.block(x+dx,y+26,0,5,6,31,'#b4bfc2','#80919a','#607581');
      this.block(x+dx,y-1,0,5,6,31,'#b4bfc2','#80919a','#607581');
    }
    this.block(x-43,y+2,16,86,30,12,'#c48f58','#ca8a4d','#a56f41');
    this.wall(x-33,y+33,20,66,6,'#956139');
    this.block(x-51,y-9,28,102,49,6,selected ? '#c6dcff' : pinned ? '#ffcd5d' : '#ffdf98',
      selected ? '#5889ce' : '#db954e', '#af703b');
    this.plane(x-50,y-8,34,100,2,'#fff1c6');
    // 책상 모서리의 연필과 지우개.
    this.plane(x+23,y,34,21,4,'#c48442');
    this.plane(x+23,y,34,21,2,'#f6ad35');
    this.plane(x+40,y,34,4,4,'#f28778');
    this.polygon([[x+23,y,34], [x+23,y+4,34], [x+18,y+2,34]], '#6b4c34');
  }

  draw(canvas, desks, pixelRatio) {
    const scale = Math.max(.5, Math.min(pixelRatio, 4096 / Math.max(this.viewWidth, this.viewHeight)));
    canvas.width = Math.ceil(this.viewWidth * scale);
    canvas.height = Math.ceil(this.viewHeight * scale);
    this.ctx = canvas.getContext('2d');
    this.ctx.scale(scale, scale);
    this.ctx.lineJoin = 'round';
    this.drawRoom();
    desks.sort((a,b) => this.project(a.x,a.y).y - this.project(b.x,b.y).y);
    for (const desk of desks) this.drawDesk(desk);
  }
}
